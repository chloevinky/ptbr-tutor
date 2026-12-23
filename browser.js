"use strict";

// The tutor without a server, for the page hosted on GitHub. It answers the same calls as
// app/main.py, follows app/tutor.py, app/levels.py and app/llm.py, and keeps everything in this
// browser's localStorage. Prompts, prices and rules come from shared.json (scripts/build_web.py).
// It is off when the page comes from the Python app on this PC.
const browserTutor = ["localhost", "127.0.0.1"].includes(location.hostname) ? null : (() => {
  const SKILLS = ["reading", "writing", "listening", "speaking"];
  const NO_KEY = "Add your Claude API key in Settings first.";
  let shared;
  const ready = fetch("shared.json", { cache: "no-cache" }).then(async (r) => {
    if (!r.ok) throw new Error("The page did not load fully. Reload it.");
    shared = await r.json();
  });
  ready.catch(() => {}); // reported by the first call that needs it

  /* ---- storage ---- */

  const now = () => new Date().toISOString();
  const today = () => new Date().toLocaleDateString("sv"); // local day as YYYY-MM-DD
  const getKey = () => localStorage.getItem("api_key") || "";
  const bandFor = (score) => shared.bands[Math.min(Math.floor(score / 20), 4)];

  function load() {
    const saved = localStorage.getItem("tutor");
    if (saved) return JSON.parse(saved);
    const seeds = shared.levels.seeds;
    return {
      last_id: 0, learner: null, sessions: [], turns: [], errors: [], vocab: [], usage: [], events: [],
      skills: SKILLS.map((skill) => ({
        skill, score: seeds[skill], band: bandFor(seeds[skill]), pinned: false, score_since: 0, band_since: 0,
      })),
    };
  }

  // One transaction: nothing is saved if `change` throws.
  function save(change) {
    const db = load();
    const result = change(db);
    try {
      localStorage.setItem("tutor", JSON.stringify(db));
    } catch {
      throw new Error("This browser's storage is full or turned off, so that could not be saved.");
    }
    return result;
  }

  function add(db, table, row) {
    row = { id: ++db.last_id, ...row };
    db[table].push(row);
    return row;
  }

  const normalise = (text) => text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}_\s]/gu, " ").trim().split(/\s+/).join(" ");

  function logErrors(db, corrections, skill) {
    for (const c of corrections) {
      const match_key = `${c.original.trim().toLowerCase()}=>${c.corrected.trim().toLowerCase()}`;
      const seen = db.errors.find((e) => e.match_key === match_key);
      if (seen) Object.assign(seen, { times_seen: seen.times_seen + 1, last_seen: now(), reason: c.reason_en });
      else add(db, "errors", {
        match_key, type: c.type, original: c.original, correction: c.corrected, reason: c.reason_en,
        skill, times_seen: 1, first_seen: now(), last_seen: now(),
      });
    }
  }

  function logVocab(db, words, session_id) {
    for (const w of words) {
      const match_key = normalise(w.pt);
      if (match_key && !db.vocab.some((v) => v.match_key === match_key)) {
        add(db, "vocab", { match_key, word: w.pt.trim(), meaning: w.en, example: w.example_pt, session_id, created_at: now() });
      }
    }
  }

  function spend(db) {
    const day = today();
    const sum = (rows) => rows.reduce((total, r) => total + r.cost, 0);
    return {
      today: sum(db.usage.filter((r) => r.date === day)),
      month: sum(db.usage.filter((r) => r.date.startsWith(day.slice(0, 7)))),
    };
  }

  /* ---- levels ---- */

  function line(points, score) {
    for (let i = 1; i < points.length; i++) {
      const [[x0, y0], [x1, y1]] = [points[i - 1], points[i]];
      if (score <= x1) return y0 + ((y1 - y0) * (score - x0)) / (x1 - x0);
    }
    return points.at(-1)[1];
  }

  const dials = (score) => ({
    difficulty: Math.round(score),
    max_words_per_sentence: Math.round(line(shared.lines.words, score)),
    max_new_words: Math.round(line(shared.lines.new_words, score)),
    passage_sentences: Math.round(line(shared.lines.passage, score)),
    english_support: score < 35 ? "full" : score < 60 ? "on_request" : "none",
    audio_speed: score < 40 ? 0.7 + (0.1 * score) / 40 : score < 60 ? 0.85 : 1,
  });

  function level(db, skill) {
    const { score, band, pinned } = db.skills.find((s) => s.skill === skill);
    return { skill, score, band, pinned, dials: dials(score) };
  }

  function step(success, cfg) {
    if (success > cfg.raise_above) return success >= 0.95 ? 3 : success >= 0.9 ? 2 : 1;
    if (success < cfg.lower_below) return success < 0.5 ? -3 : success < 0.6 ? -2 : -1;
    return 0;
  }

  // Stores one graded item, moves the score, and returns a notice if the band changed.
  function record(db, session_id, skill, mode, result, help = []) {
    const cfg = shared.levels;
    for (const item of new Set(help)) result *= cfg.help_multiplier[item];
    result = Math.min(Math.max(result, 0), 1);
    const row = db.skills.find((s) => s.skill === skill);
    const event = add(db, "events", { session_id, skill, mode, result, help, score_after: row.score, created_at: now() });
    if (row.pinned) return null;

    const results = db.events.filter((e) => e.skill === skill && e.id > row.score_since).map((e) => e.result);
    if (results.length >= cfg.min_items && (results.length - cfg.min_items) % cfg.update_every === 0) {
      const recent = results.slice(-cfg.window);
      const success = Number((recent.reduce((a, b) => a + b, 0) / recent.length).toFixed(6));
      row.score = Math.min(Math.max(row.score + step(success, cfg), 0), 100);
      event.score_after = row.score;
    }

    // The band moves once enough separate sessions in a row finished past its edge.
    const finished = new Map(); // session -> its latest event
    for (const e of db.events) {
      if (e.skill !== skill || e.id <= row.band_since) continue;
      finished.delete(e.session_id);
      finished.set(e.session_id, e.score_after);
    }
    const scores = [...finished.values()].slice(-cfg.band_sessions);
    if (scores.length < cfg.band_sessions) return null;
    const index = shared.bands.indexOf(row.band), old = row.band;
    if (index < 4 && scores.every((s) => s >= (index + 1) * 20)) row.band = shared.bands[index + 1];
    else if (index > 0 && scores.every((s) => s < index * 20)) row.band = shared.bands[index - 1];
    else return null;
    row.band_since = event.id;
    return `Your ${skill} level is now ${row.band} (it was ${old}).`;
  }

  /* ---- Claude ---- */

  function costOf(price, uncached, write, read, output) {
    const long = price.long_prompt;
    if (long && uncached + write + read > long.threshold_tokens) price = long;
    return (uncached * price.input + write * price.cache_write + read * price.cache_read + output * price.output) / 1e6;
  }

  function checkCaps(route, body) {
    // About 2.5 characters a token overestimates Portuguese and English; 500 covers overhead.
    const tokens = Math.floor(JSON.stringify([body.system, body.messages, body.output_config]).length / 2.5) + 500;
    const worst = costOf(shared.prices[route.model], 0, tokens, 0, route.max_tokens);
    const spent = spend(load());
    for (const [period, label] of [["today", "daily"], ["month", "monthly"]]) {
      const cap = shared.caps[`${label}_usd`];
      if (spent[period] + worst > cap) {
        throw new Error(`The ${label} spending cap of $${cap.toFixed(2)} stopped this request: ` +
          `$${spent[period].toFixed(2)} is spent and it could cost up to $${worst.toFixed(2)}.`);
      }
    }
    return worst;
  }

  const logUsage = (task, model, tokens_in, tokens_out, cache_read, cache_write, cost) => save((db) =>
    add(db, "usage", { date: today(), created_at: now(), task, model, tokens_in, tokens_out, cache_read, cache_write, cost }));

  async function send(body, onTimeout) {
    for (let retries = shared.api.max_retries; ; retries--) {
      let response;
      try {
        response = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          signal: AbortSignal.timeout(shared.api.timeout_seconds * 1000),
          headers: {
            "content-type": "application/json", "x-api-key": getKey(), "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true", // the key is the learner's own and stays here
          },
          body: JSON.stringify(body),
        });
        if (response.ok) return await response.json();
      } catch (error) {
        if (error.name === "TimeoutError") {
          onTimeout(); // the reply may still be billed
          throw new Error("Claude took too long to answer. Please try again.");
        }
        throw new Error("Could not reach Claude. Check your internet connection.");
      }
      if (retries > 0 && (response.status === 429 || response.status >= 500)) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }
      const detail = (await response.json().catch(() => ({}))).error?.message || "no details";
      if (response.status === 401) throw new Error("Claude rejected the API key. Check it in Settings.");
      if (response.status === 402 || /credit balance/i.test(detail)) {
        throw new Error("Your Claude API account has a billing problem. Check it at platform.claude.com.");
      }
      if (response.status === 429) throw new Error("Claude is limiting requests right now. Wait a minute and try again.");
      throw new Error(`Claude returned an error (${response.status}): ${detail}`);
    }
  }

  // One call at a time, so two requests cannot both pass the cap check on the same money.
  let queue = Promise.resolve();
  function ask(...args) {
    const result = queue.then(() => askNow(...args));
    queue = result.catch(() => {});
    return result;
  }

  async function askNow(task, cached, uncached, messages, shape) {
    if (!getKey()) throw new Error(NO_KEY);
    const route = shared.tasks[task];
    const system = cached.map((text) => ({ type: "text", text, cache_control: { type: "ephemeral" } }));
    if (uncached) system.push({ type: "text", text: uncached });
    const body = {
      model: route.model, max_tokens: route.max_tokens, system, messages,
      output_config: { effort: route.effort, format: { type: "json_schema", schema: shared.schemas[shape] } },
    };
    const worst = checkCaps(route, body);
    const response = await send(body, () => logUsage(task, route.model, 0, 0, 0, 0, worst));
    const u = response.usage, write = u.cache_creation_input_tokens || 0, read = u.cache_read_input_tokens || 0;
    logUsage(task, route.model, u.input_tokens + write + read, u.output_tokens, read, write,
      costOf(shared.prices[route.model], u.input_tokens, write, read, u.output_tokens));
    if (response.stop_reason === "refusal") throw new Error("Claude declined to answer that message. Try rephrasing it.");
    if (response.stop_reason !== "end_turn") throw new Error(`Claude's answer was cut short (${response.stop_reason}). Please try again.`);
    try {
      return JSON.parse(response.content.findLast((b) => b.type === "text").text);
    } catch {
      throw new Error("Claude's answer could not be read. Please try again.");
    }
  }

  /* ---- context for each call ---- */

  function snapshot(db) {
    if (!db.learner) throw new Error("Fill in your interests and goals first.");
    const { recurring_errors, known_vocab } = shared.context;
    const errors = [...db.errors]
      .sort((a, b) => b.times_seen - a.times_seen || b.last_seen.localeCompare(a.last_seen)).slice(0, recurring_errors);
    return [
      "# This learner",
      "Native language: English.",
      `Interests: ${db.learner.interests || "not given"}`,
      `Goals: ${db.learner.goals || "not given"}`,
      "",
      "## Recurring errors (reuse these in new material)",
      ...(errors.length ? errors.map((e) => `- [${e.type}] ${e.original} → ${e.correction} (seen ${e.times_seen}×)`) : ["None logged yet."]),
      "",
      "## Words met so far (reuse these)",
      db.vocab.slice(-known_vocab).reverse().map((v) => v.word).join(", ") || "None logged yet.",
    ].join("\n");
  }

  const cachedText = (prompt, snap) => [`${shared.prompts[prompt]}\n\n${shared.prompts.rules}`, snap];

  function levelText(skill) {
    const { band, dials: d } = level(load(), skill);
    const rule = shared.behaviour[band];
    const english = {
      full: "Fill `reply_en` with an English translation of `reply_pt`.",
      on_request: "Leave `reply_en` empty; the learner can ask for a translation.",
      none: "Leave `reply_en` empty.",
    }[d.english_support];
    return [
      "# Level for this reply",
      `Skill: ${skill}. Band: ${band}. Difficulty: ${d.difficulty} out of 100.`,
      `Language of instruction: ${rule.instruction}`,
      `Correction: ${rule.correction}`,
      `Turn length: ${rule.turn}`,
      `Longest sentence: ${d.max_words_per_sentence} words.`,
      `New words: at most ${d.max_new_words}.`,
      `English support: ${english}`,
    ].join("\n");
  }

  const said = (turn) => [turn.reply.reply_pt, turn.reply.reply_en].filter(Boolean).join("\n");
  const turnsOf = (db, id, after = 0) => db.turns.filter((t) => t.session_id === id && t.id > after);

  // Session summary plus the recent turns as messages, folding old turns in when needed.
  async function pastTurns(session) {
    const { max_turns, summarise_chunk } = shared.context;
    let turns = turnsOf(load(), session.id, session.summarised_to), summary = session.summary;
    if (turns.length > max_turns) {
      const old = turns.splice(0, Math.max(summarise_chunk, turns.length - max_turns));
      const lines = old.map((t) => `Learner: ${t.learner_text || "(session start)"}\nTutor: ${said(t)}`);
      summary = (await ask("summary", [shared.prompts.summary], "", [{
        role: "user", content: `Summary so far:\n${summary || "(none)"}\n\nNew turns:\n${lines.join("\n")}`,
      }], "Text")).text;
      save((db) => Object.assign(find(db, session.id), { summary, summarised_to: old.at(-1).id }));
    }
    return [summary, turns.flatMap((t) => [
      { role: "user", content: t.learner_text || "(The learner opens the session.)" },
      { role: "assistant", content: said(t) },
    ])];
  }

  /* ---- marking ---- */

  // Drops corrections that change nothing or quote words the learner never wrote.
  function cleanCorrections(text, corrections) {
    const written = new Set(normalise(text).split(" "));
    return corrections.filter((c) => {
      const quoted = normalise(c.original).split(" ").filter(Boolean);
      return c.original.trim() !== c.corrected.trim() && quoted.length > 0 &&
        quoted.filter((w) => written.has(w)).length * 2 >= quoted.length;
    });
  }

  // Share of the learner's sentences that needed no correction.
  function shareCorrect(text, corrections) {
    const sentences = text.split(/[.!?\n]+/).map(normalise).filter(Boolean);
    if (!sentences.length) return 0;
    const wrong = new Set();
    let unplaced = 0;
    for (const c of corrections) {
      const hit = sentences.findIndex((s) => ` ${s} `.includes(` ${normalise(c.original)} `));
      if (hit >= 0) wrong.add(hit);
      else unplaced += 1;
    }
    return 1 - Math.min(wrong.size + unplaced, sentences.length) / sentences.length;
  }

  function shapeReply(mode, reply, corrections) {
    const { band, dials: d } = level(load(), "writing");
    const shaped = { ...reply, corrections };
    if (mode === "conversation" && d.english_support !== "full") shaped.reply_en = "";
    if (!shaped.reply_pt.trim() && (mode === "conversation" || !shaped.reply_en.trim())) {
      throw new Error("Claude sent an empty reply. Please try again.");
    }
    shaped.deferred = mode === "conversation" && shared.behaviour[band].defer_corrections;
    return shaped;
  }

  /* ---- sessions ---- */

  function find(db, id) {
    const session = db.sessions.find((s) => s.id === id);
    if (!session) throw new Error("Session not found.");
    return session;
  }

  function open(id) {
    const session = find(load(), id);
    if (session.ended_at) throw new Error("This session has ended.");
    return session;
  }

  const create = (db, mode, snap, data = {}) =>
    add(db, "sessions", { mode, started_at: now(), ended_at: null, snapshot: snap, summary: "", summarised_to: 0, data }).id;
  const addTurn = (db, session_id, learner_text, reply) =>
    add(db, "turns", { session_id, created_at: now(), learner_text, reply, help: [] });

  function view(id) {
    const db = load(), session = find(db, id), ended = Boolean(session.ended_at), data = session.data;
    // Do not give the answers away.
    if (data.passage && !data.grades) data.passage.questions = data.passage.questions.map(({ question }) => ({ question }));
    const turns = turnsOf(db, id).map(({ id, learner_text, reply, help }) => ({
      id, learner_text, help,
      reply: reply.deferred && !ended ? { ...reply, corrections: [], assessment: { skill: "none", result: 0, note: "" } } : reply,
    }));
    return { id, mode: session.mode, started_at: session.started_at, ended, data, turns };
  }

  async function start(mode, topic) {
    const db = load(), snap = snapshot(db);
    if (mode === "reading") return startReading(db, snap, topic);
    if (mode !== "conversation") return view(save((d) => create(d, mode, snap)));
    const used = db.turns.filter((t) => t.learner_text === null).slice(-5).reverse().map((t) => `- ${t.reply.reply_pt}`);
    let request = "(The learner opens the session.) Start the scene and give the learner something to answer.";
    if (topic) request += `\nThe learner asked for this topic: ${topic}`;
    if (used.length) request += `\nChoose a different scene from these recent openings:\n${used.join("\n")}`;
    const reply = shapeReply("conversation", await ask("conversation", cachedText("conversation", snap),
      levelText("writing"), [{ role: "user", content: request }], "TutorReply"), []);
    return view(save((d) => {
      const id = create(d, mode, snap);
      addTurn(d, id, null, reply);
      logVocab(d, reply.new_vocab, id);
      return id;
    }));
  }

  async function takeTurn(id, text) {
    const session = open(id), mode = session.mode;
    if (mode === "reading") throw new Error("This session does not take messages.");
    // In writing mode each text is corrected on its own.
    const [summary, messages] = mode === "writing" ? ["", []] : await pastTurns(session);
    const reply = await ask(mode, cachedText(mode, session.snapshot),
      levelText("writing") + (summary ? `\n\n# Session so far\n${summary}` : ""),
      [...messages, { role: "user", content: text }], mode === "writing" ? "WritingReply" : "TutorReply");
    // Explain mode discusses mistakes the learner quotes on purpose, so nothing is logged.
    const corrections = mode === "explain" ? [] : cleanCorrections(text, reply.corrections);
    const shaped = shapeReply(mode, reply, corrections);
    const graded = mode !== "explain" && reply.assessment.skill !== "none";
    const result = graded ? shareCorrect(text, corrections) : 0;
    shaped.assessment = { skill: graded ? "writing" : "none", result, note: reply.assessment.note };
    const notice = save((db) => {
      const help = mode === "conversation" ? turnsOf(db, id).at(-1)?.help : [];
      addTurn(db, id, text, shaped);
      logErrors(db, corrections, "writing");
      logVocab(db, shaped.new_vocab, id);
      return graded ? record(db, id, "writing", mode, result, help) : null;
    });
    return { ...view(id), notice };
  }

  const translate = async (text) =>
    (await ask("translate", [shared.prompts.translate], "", [{ role: "user", content: text }], "Text")).text;

  async function sayInEnglish(id) {
    const session = open(id);
    if (session.mode === "reading") {
      if (!session.data.translation) {
        const translation = await translate(session.data.passage.text_pt);
        save((db) => Object.assign(find(db, id).data, { translation, help: ["english"] }));
      }
      return view(id);
    }
    const turn = turnsOf(load(), id).at(-1);
    if (!turn) throw new Error("There is nothing to translate yet.");
    if (!turn.reply.reply_en) {
      const reply_en = await translate(turn.reply.reply_pt);
      save((db) => {
        const saved = db.turns.find((t) => t.id === turn.id);
        saved.reply.reply_en = reply_en;
        saved.help = ["english"];
      });
    }
    return view(id);
  }

  async function end(id) {
    const db = load(), session = find(db, id);
    if (session.ended_at) return view(id);
    const held = turnsOf(db, id).filter((t) => t.reply.deferred).flatMap((t) => t.reply.corrections);
    let recap;
    if (held.length) {
      const listing = held.map((c) => `- ${c.original} → ${c.corrected} [${c.type}] ${c.reason_en}`).join("\n");
      try {
        recap = (await ask("recap", cachedText("recap", session.snapshot), levelText("writing"),
          [{ role: "user", content: `Corrections from this session:\n${listing}` }], "Text")).text;
      } catch (error) {
        recap = `The written recap is missing: ${error.message}`; // the corrections themselves are saved
      }
    }
    save((d) => {
      const saved = find(d, id);
      if (recap) saved.data.recap = recap;
      saved.ended_at = now();
    });
    return view(id);
  }

  async function startReading(db, snap, topic) {
    const { band, dials: d } = level(db, "reading");
    const titles = db.sessions.filter((s) => s.mode === "reading").slice(-5).reverse().map((s) => s.data.passage.title);
    let request = `Write a text of about ${d.passage_sentences} sentences with 4 comprehension questions. ` +
      `Write the questions in ${["Pre-A1", "A1"].includes(band) ? "English" : "Portuguese"}.`;
    if (topic) request += `\nThe learner asked for this topic: ${topic}`;
    if (titles.length) request += `\nChoose a different subject from these recent texts: ${titles.join("; ")}`;
    const passage = await ask("reading_write", cachedText("reading_write", snap), levelText("reading"),
      [{ role: "user", content: request }], "Passage");
    if (!passage.questions.length || !passage.text_pt.trim()) throw new Error("Claude sent an incomplete text. Please try again.");
    return view(save((d2) => {
      const id = create(d2, "reading", snap, { passage });
      logVocab(d2, passage.new_vocab, id);
      return id;
    }));
  }

  async function gradeReading(id, answers) {
    const session = open(id), { passage, grades: done } = session.data;
    if (session.mode !== "reading" || done) throw new Error("These answers cannot be graded again.");
    const grades = passage.questions.map(() => ({ result: 0, feedback: "" }));
    const answered = answers.flatMap((a, i) => (a.trim() ? [i] : []));
    let corrections = [];
    if (answered.length) {
      const sheet = answered.map((i) => `Question ${i + 1}: ${passage.questions[i].question}\n` +
        `Expected: ${passage.questions[i].expected_answer}\nLearner's answer: ${answers[i]}`).join("\n\n");
      const graded = await ask("reading_grade", cachedText("reading_grade", session.snapshot), levelText("reading"),
        [{ role: "user", content: `Text:\n${passage.text_pt}\n\n${sheet}` }], "ReadingGrade");
      for (const i of answered) {
        const grade = graded.grades.findLast((g) => g.number === i + 1);
        if (!grade) throw new Error("Claude did not grade every answer. Please try again.");
        grades[i] = { result: Math.min(Math.max(grade.result, 0), 1), feedback: grade.feedback };
      }
      corrections = cleanCorrections(answers.join("\n"), graded.corrections);
    }
    const notice = save((db) => {
      const saved = find(db, id);
      Object.assign(saved.data, { answers, grades, corrections });
      saved.ended_at = now();
      let news = null;
      for (const g of grades) news = record(db, id, "reading", "reading", g.result, saved.data.help) || news;
      // Mistakes in the answers are writing mistakes; they do not affect the reading result.
      logErrors(db, corrections, "writing");
      return news;
    });
    return { ...view(id), notice };
  }

  /* ---- the calls the page makes ---- */

  function usage(db) {
    const groups = new Map();
    for (const r of db.usage) {
      const key = `${r.date} ${r.model}`;
      const g = groups.get(key) || { date: r.date, model: r.model, calls: 0, tokens_in: 0, cache_read: 0, tokens_out: 0, cost: 0 };
      g.calls += 1;
      for (const k of ["tokens_in", "cache_read", "tokens_out", "cost"]) g[k] += r[k];
      groups.set(key, g);
    }
    return [...groups.values()].sort((a, b) => b.date.localeCompare(a.date) || a.model.localeCompare(b.model));
  }

  async function api(path, method, body) {
    await ready;
    const db = load();
    const [, section, id, action] = path.split("/");
    if (section === "state") {
      return { learner: db.learner, skills: SKILLS.map((s) => level(db, s)), spend: spend(db), caps: shared.caps, key_found: Boolean(getKey()) };
    }
    if (section === "learner") return save((d) => (d.learner = { interests: body.interests.trim(), goals: body.goals.trim() }));
    if (section === "errors") return db.errors.sort((a, b) => b.last_seen.localeCompare(a.last_seen) || b.id - a.id);
    if (section === "usage") return usage(db);
    if (section === "skills") {
      // Evidence gathered before a score is set by hand no longer counts.
      save((d) => Object.assign(d.skills.find((s) => s.skill === id), {
        score: body.score, band: bandFor(body.score), pinned: body.pinned, score_since: d.last_id, band_since: d.last_id,
      }));
      return level(load(), id);
    }
    if (method === "GET" && !id) {
      return db.sessions.slice(-100).reverse().map((s) => ({
        id: s.id, mode: s.mode, started_at: s.started_at, ended_at: s.ended_at, title: s.data.passage?.title,
        messages: turnsOf(db, s.id).filter((t) => t.learner_text !== null).length,
      }));
    }
    if (!id) return start(body.mode, body.topic.trim());
    const session = Number(id);
    if (!action) return view(session);
    return { turns: () => takeTurn(session, body.text.trim()), answers: () => gradeReading(session, body.answers.map((a) => a.trim())),
      english: () => sayInEnglish(session), end: () => end(session) }[action]();
  }

  /* ---- voice: the Brazilian voice built into the browser or device ---- */

  function language(text, fallback = "pt") {
    const words = text.replaceAll("’", "'").toLowerCase().match(/\p{L}+(?:'\p{L}+)?/gu) || [];
    let pt = 0, en = 0;
    for (const w of words) {
      pt += shared.portuguese.includes(w) + 2 * /[ãõáéíóúâêôàç]/.test(w);
      en += shared.english.includes(w);
    }
    return pt === en ? fallback : pt > en ? "pt" : "en";
  }

  // Short pieces with a language each. Portuguese quoted in an English explanation is its own piece.
  function segments(text, lang) {
    if (lang === "auto") lang = language(text);
    const pieces = [];
    for (const row of text.split("\n")) {
      if (lang === "pt") { pieces.push([row, "pt"]); continue; }
      let at = 0;
      for (const m of row.matchAll(/["“”„«»]([^"“”„«»]+)["“”„«»]|\*([^*\n]+)\*/g)) {
        const quote = m[1] || m[2];
        pieces.push([row.slice(at, m.index), "en"], [quote, language(quote)]);
        at = m.index + m[0].length;
      }
      pieces.push([row.slice(at), "en"]);
    }
    // Some browsers cut speech off after about 15 seconds, so no piece is longer than 120 characters.
    return pieces.flatMap(([piece, l]) => piece.split(/(?<=[.!?…])\s+/)
      .flatMap((s) => s.match(/\S.{0,119}(?=\s|$)|\S{1,120}/g) || [])
      .filter((s) => /[\p{L}\p{N}]/u.test(s)).map((s) => ({ text: s, lang: l })));
  }

  // Some browsers list their voices a moment after the page opens.
  const voices = () => new Promise((resolve) => {
    if (speechSynthesis.getVoices().length) return resolve(speechSynthesis.getVoices());
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 2000);
  });

  function pick(list, lang) {
    const matching = list.filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith(lang));
    return matching.find((v) => /natural|premium|enhanced/i.test(v.name)) || matching.find((v) => /google/i.test(v.name)) || matching[0];
  }

  const hush = () => window.speechSynthesis?.cancel();

  async function speak(items, stopped) {
    await ready;
    if (!window.speechSynthesis) throw new Error("This browser cannot read aloud. Try Edge or Chrome.");
    const list = await voices(), pt = pick(list, "pt-br"), en = pick(list, "en-us") || pick(list, "en");
    if (!pt) throw new Error("This browser has no Brazilian voice. Open the page in Edge, or add a Brazilian Portuguese voice to your device.");
    const speed = level(load(), "listening").dials.audio_speed;
    for (const { text, lang } of items.flatMap((i) => segments(i.text, i.lang))) {
      if (stopped()) return;
      await new Promise((resolve, reject) => {
        const u = new SpeechSynthesisUtterance(text);
        u.voice = lang === "pt" ? pt : en || pt;
        u.lang = u.voice.lang;
        u.rate = lang === "pt" ? speed : 1;
        u.onend = resolve;
        u.onerror = (e) => {
          if (["canceled", "interrupted"].includes(e.error)) resolve();
          else reject(new Error(e.error === "not-allowed" ? "Your browser blocked the sound. Press Listen to hear it." : "The voice stopped working. Press Listen to try again."));
        };
        browserTutor.utterance = u; // Chrome can drop an utterance nothing refers to
        speechSynthesis.speak(u);
      });
    }
  }

  // Accepts the key alone or the whole line copied from .env.
  function setKey(text) {
    const key = text.trim().replace(/^ANTHROPIC_API_KEY\s*=\s*/, "").replace(/^["']|["']$/g, "").trim();
    if (key && !/^sk-ant-[\w-]+$/.test(key)) throw new Error("That does not look like a Claude API key. It starts with sk-ant-.");
    if (key) localStorage.setItem("api_key", key);
    else localStorage.removeItem("api_key");
  }

  return { api, speak, hush, setKey };
})();
