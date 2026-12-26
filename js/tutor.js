// The lesson: what the tutor is told, what comes back, and what is saved.
import { ask } from "./claude.js";
import { BANDS, BEHAVIOUR, CONTEXT, SKILLS } from "./config.js";
import { GRAMMAR, SITUATIONS, SOUNDS } from "./content.js";
import { level, record } from "./levels.js";
import { PROMPTS, SHAPES } from "./prompts.js";
import { language } from "./speech.js";
import { add, bandFor, cleanNames, db, find, knownNames, markDay, now, save, today } from "./store.js";

/* ---- comparing words ---- */

const normalise = (text) => text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}_\s]/gu, " ").trim().split(/\s+/).join(" ");
const plain = (text) => text.normalize("NFD").replace(/\p{M}/gu, "");

// Lines up what was meant with what was said. Gives each target word, whether it was heard, and the share that was.
function compare(target, given) {
  const shown = target.split(/\s+/).filter((w) => normalise(w)), a = shown.map((w) => plain(normalise(w))), b = plain(normalise(given)).split(" ").filter(Boolean);
  const best = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) best[i][j] = a[i] === b[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  }
  const words = [];
  for (let i = 0, j = 0; i < a.length; i++) {
    while (j < b.length && a[i] !== b[j] && best[i][j + 1] >= best[i + 1][j] && best[i][j] === best[i][j + 1]) j++;
    const hit = j < b.length && a[i] === b[j];
    words.push({ word: shown[i], score: hit ? 100 : 0 });
    if (hit) j++;
  }
  return { words, result: words.length ? words.filter((w) => w.score).length / words.length : 0 };
}

/* ---- what the tutor knows about the learner ---- */

function weakSounds() {
  return SOUNDS.map((s) => ({ ...s, ...db().sounds[s.id] })).filter((s) => s.count >= 3 && s.average < 80).sort((a, b) => a.average - b.average);
}

function nameText() {
  const { name } = db().learner, others = knownNames().filter((n) => n !== name);
  return [`Their name: ${name || "not known yet"}`, others.length && `Names of people and places in their life: ${others.join(", ")}`].filter(Boolean).join("\n");
}

function snapshot() {
  const { learner, vocab, errors, notes } = db(), weak = weakSounds();
  const top = [...errors].sort((a, b) => b.times_seen - a.times_seen || b.last_seen.localeCompare(a.last_seen)).slice(0, CONTEXT.recurring_errors);
  const past = notes.filter((n) => n.remember).slice(-CONTEXT.notes);
  return [
    "# This learner",
    `Today is ${today()}. Native language: English.`,
    nameText(),
    `Interests: ${learner.interests || "not known yet"}`,
    `Goals: ${learner.goals || "not known yet"}`,
    ...(weak.length ? ["", "## Sounds they find hard", ...weak.map((s) => `- ${s.name}, as in ${s.like}. ${s.how}`)] : []),
    "", "## Your notes from earlier lessons", ...(past.length ? past.map((n) => `- ${n.created_at.slice(0, 10)}: ${n.remember}`) : ["None yet."]),
    "", "## Mistakes they keep making", ...(top.length ? top.map((e) => `- ${e.original} → ${e.correction} (${e.type}, ${e.times_seen}×)`) : ["None noted yet."]),
    "", "## Words they have met lately", vocab.slice(-CONTEXT.known_vocab).reverse().map((v) => v.word).join(", ") || "None noted yet.",
  ].join("\n");
}

// Being spoken to depends on listening, so that decides how much English the tutor uses.
function levelText() {
  const rule = BEHAVIOUR[level("listening").band];
  return [
    "# Their level",
    ...SKILLS.map((skill) => {
      const l = level(skill);
      return `- ${capital(skill)}: ${l.band}, ${Math.round(l.score)} of 100. Sentences up to about ${l.words} words, with ${l.new_words} new in one go.`;
    }),
    `Language to teach in: ${rule.instruction}`,
    `How to correct: ${rule.correction}`,
    `How much Portuguese at once: ${rule.turn}`,
    "This is where they were last time. Trust what you see now over these numbers.",
  ].join("\n");
}
const capital = (text) => text[0].toUpperCase() + text.slice(1);

/* ---- sessions ---- */

export const LIVE = ["meeting", "lesson", "chat"]; // sessions from before the desk have other modes
export const session = (id) => find(db(), "sessions", id);
export const turnsOf = (id) => db().turns.filter((t) => t.session_id === Number(id));
export const openSession = () => db().sessions.findLast((s) => LIVE.includes(s.mode) && !s.ended_at);
export const deskOf = (s) => s.data.sheets[s.data.sheet - 1];

const goodSheets = (sheets) => sheets.filter((s) => s.lines.length || s.kind === "writing")
  .map((s) => ({ ...s, given: [], marks: null, opened: false }));

// Shown to the tutor when a sheet reaches the desk, since the tutor cannot see the screen.
const sheetText = (s, number) => [`Sheet ${number} (${s.kind}): ${s.title}`, `Task: ${s.task_en}`,
  ...s.lines.map((l, i) => `${i + 1}. ${l.speaker ? `${l.speaker}: ` : ""}${l.pt} | ${l.en}${l.answer ? ` | answer: ${l.answer}` : ""}`),
  `Notes for you: ${s.tutor_notes}`].join("\n");

// The parts of a reply the tutor needs to see again. The rest is the app's business.
const remembered = ({ say, ask: next, target_pt, sheet, line, new_sheet, jot, over }) => JSON.stringify({ say, ask: next, target_pt, sheet, line, new_sheet, jot, over });

const askTutor = (mode, system, turns, message) => ask("tutor", {
  system: [PROMPTS[mode], system], schema: SHAPES.tutor,
  messages: [...turns.slice(-CONTEXT.turns).flatMap((t) => [{ role: "user", content: t.sent }, { role: "assistant", content: remembered(t.reply) }]), { role: "user", content: message }],
});

const poor = (words) => [...new Set((words || []).filter((w) => w.score !== null && w.score < 60).map((w) => w.word))];
const unclear = (heard) => poor(heard.words);

// Drops corrections that change nothing or quote words the learner never used.
// What was said is known only through a recogniser, so for speech anything it was unsure of goes as well.
function cleanCorrections(text, corrections, heard) {
  const written = new Set(normalise(text).split(" "));
  return corrections.filter((c) => {
    const quoted = normalise(c.original).split(" ").filter(Boolean);
    if (language(c.original, "") === "en") return false; // a translation, not a correction
    if (heard) {
      const before = plain(normalise(c.original)), after = plain(normalise(c.corrected));
      if (before === after) return false; // only an accent or a comma
      if (` ${after} `.includes(` ${before} `)) return false; // a short answer made longer
      if ((heard.maybe || []).some((m) => ` ${plain(normalise(m))} `.includes(` ${after} `))) return false; // they may well have said it right
      const kept = heard.exact ? normalise(c.corrected).split(" ") : []; // with a careful recogniser, only the wrong words themselves must be clear
      const judged = ` ${quoted.filter((w) => !kept.includes(w)).join(" ")} `;
      if ([...unclear(heard), ...(heard.doubts || [])].some((w) => judged.includes(` ${normalise(w)} `))) return false;
    }
    return c.original.trim() !== c.corrected.trim() && quoted.length > 0 && quoted.filter((w) => written.has(w)).length * 2 >= quoted.length;
  });
}

// One piece for each stretch of a language, so the voice does not stop in the middle of a sentence.
const joined = (say) => say.filter((p) => p.text.trim()).reduce((all, { lang, text }) => {
  const last = all.at(-1), piece = text.trim();
  if (last?.lang === lang) last.text += (/^[.,;:!?…)]/.test(piece) ? "" : " ") + piece;
  else all.push({ lang, text: piece });
  return all;
}, []);

// Puts a reply on the desk: any new sheet, the sheet in front, and the line pointed at.
function applyReply(d, id, reply) {
  const { data } = find(d, "sessions", id), added = goodSheets(reply.new_sheet).slice(0, 1);
  data.sheets.push(...added);
  data.sheet = added.length ? data.sheets.length : Math.min(Math.max(reply.sheet, 0), data.sheets.length);
  reply.sheet = data.sheet; // where it really ended up, for the tabs and for what the tutor remembers
  const desk = data.sheets[data.sheet - 1];
  data.line = desk && reply.line >= 1 && reply.line <= desk.lines.length ? reply.line : 0;
  if (reply.ask === "repeat" && !reply.target_pt.trim()) reply.ask = "answer";
  if (reply.ask === "listen" && !reply.target_pt.trim() && !desk) reply.ask = "answer";
  if (reply.ask === "sheet" && !["exercise", "writing"].includes(desk?.kind)) reply.ask = "answer";
  // The app plays the target itself. Said in the talk as well, a "listen" would give itself away.
  if (reply.ask === "listen") reply.say = reply.say.filter((p) => p.lang === "en" || normalise(p.text) !== normalise(reply.target_pt));
  reply.say = joined(reply.say);
  data.over = reply.over;
  for (const w of reply.new_vocab) {
    const match_key = normalise(w.pt);
    if (match_key && !d.vocab.some((v) => v.match_key === match_key)) {
      add(d, "vocab", { match_key, word: w.pt.trim(), meaning: w.en, example: w.example_pt, session_id: id, created_at: now() });
    }
  }
}

// Names to listen for from now on. Only what the learner said or typed counts, spelled out or not, never a guess.
function keepNames(d, names, message) {
  const letters = (text) => plain(text).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""), said = letters(message);
  d.learner.names = cleanNames([...names.filter((n) => letters(n) && said.includes(letters(n))), ...d.learner.names]);
}

const spoke = (reply) => reply.say.some((p) => p.text.trim()) || reply.target_pt.trim();
const empty = () => new Error("Your tutor lost the thread. Please try again.");

export async function start(mode, request = "") {
  const system = mode === "meeting" ? `Nothing else is known about this learner yet.\n${nameText()}` : `${snapshot()}\n\n${levelText()}`;
  const message = `[start] The learner sits down.${request ? ` They said they would like this today: ${request}` : ""}`;
  const reply = await askTutor(mode, system, [], message);
  if (!spoke(reply)) throw empty();
  reply.corrections = [];
  return save((d) => {
    const title = { meeting: "First meeting", lesson: "Lesson", chat: "A talk" }[mode];
    const { id } = add(d, "sessions", { mode, started_at: now(), ended_at: null, data: { title, request, system, sheets: [], sheet: 0, line: 0, waiting: [], over: false } });
    applyReply(d, id, reply);
    add(d, "turns", { session_id: id, created_at: now(), learner_text: null, sent: message, reply, help: [] });
    return id;
  });
}

// Something the tutor should hear about along with the learner's next message.
const tellLater = (d, id, note) => find(d, "sessions", id).data.waiting.push(note);

export const addHelp = (id, kind) => save((d) => {
  const turn = d.turns.findLast((t) => t.session_id === id);
  if (turn && !turn.help.includes(kind)) turn.help.push(kind);
});

export const openText = (id, number) => save((d) => {
  find(d, "sessions", id).data.sheets[number - 1].opened = true;
  tellLater(d, id, `[The learner opened the text of sheet ${number} and can read it now.]`);
});

export const keepAnswer = (id, number, i, text) => save((d) => (find(d, "sessions", id).data.sheets[number - 1].given[i] = text));

const BUTTONS = { stuck: ["Asked for a hint", "[stuck]"], english: ["Asked for that in English", "[english]"] };

// One message from the learner. `heard` comes from the microphone, `button` is a help button, `answers` a sheet handed in.
export async function send(id, { text = "", heard, button, answers }) {
  const s = session(id), past = turnsOf(id), before = past.at(-1).reply, desk = deskOf(s), number = s.data.sheet;
  if (s.ended_at) throw new Error("This lesson has finished.");
  let shown = text, message = text, graded = null, marks = null, sounds = [];
  if (button) {
    [shown, message] = BUTTONS[button];
  } else if (answers) {
    if (desk.kind === "writing") {
      shown = answers[0];
      message = `[handed in] Sheet ${number}:\n${shown}`;
    } else {
      marks = desk.lines.map((l, i) => {
        const a = normalise(answers[i] || ""), b = normalise(l.answer);
        return a === b ? 1 : a && plain(a) === plain(b) ? 0.5 : 0;
      });
      shown = `Handed in “${desk.title}”`;
      message = `[handed in] Sheet ${number}:\n${desk.lines.map((l, i) => `${i + 1}. ${answers[i] || "(empty)"} (${{ 1: "right", 0.5: "only the accent is wrong", 0: `wrong, expected: ${l.answer}` }[marks[i]]})`).join("\n")}`;
      graded = ["writing", marks.reduce((a, b) => a + b, 0) / marks.length];
    }
  } else if (heard) {
    shown = heard.text;
    message = [`[spoken${heard.exact ? ", word for word" : ""}] ${shown}`, heard.doubts?.length && `May be misheard: ${heard.doubts.join(", ")}`, heard.maybe?.length && `It may also have been: ${heard.maybe.join(" | ")}`,
      unclear(heard).length > 0 && `Not said clearly: ${unclear(heard).join(", ")}`].filter(Boolean).join("\n");
    if (heard.words && before.ask !== "repeat") sounds = heard.words;
    if (before.ask === "repeat") {
      const { words, result } = heard.words ? { words: heard.words, result: heard.score / 100 } : compare(before.target_pt, shown);
      const weak = poor(words);
      message = `[repeated] Asked for: ${before.target_pt}\nHeard: ${shown}\n${heard.words ? "Pronunciation" : "Match"}: ${Math.round(result * 100)} of 100.${weak.length ? ` Weakest words: ${weak.join(", ")}.` : ""}`;
      graded = ["speaking", result];
      if (heard.words) sounds = words.filter((w) => !w.missed);
      heard = { ...heard, words };
    }
  }
  const waiting = [...s.data.waiting], sent = [...waiting, message].join("\n\n");
  const reply = await askTutor(s.mode, s.data.system, past, sent);
  if (!spoke(reply)) throw empty();
  const own = button || marks || graded ? "" : shown;
  reply.corrections = cleanCorrections(own, reply.corrections, heard);
  reply.new_vocab = reply.new_vocab.filter((w) => !` ${normalise(own)} `.includes(` ${normalise(w.pt).replace(/^(o|a|os|as|um|uma) /, "")} `)); // they know it, since they just used it
  reply.held = level(heard ? "speaking" : "writing").defer && s.mode !== "meeting";
  return save((d) => {
    const { data } = find(d, "sessions", id), skill = heard ? "speaking" : "writing";
    data.waiting.splice(0, waiting.length);
    if (answers) Object.assign(data.sheets[number - 1], { given: answers, marks: marks || [] });
    applyReply(d, id, reply);
    if (!button) keepNames(d, reply.names, shown);
    const help = d.turns.findLast((t) => t.session_id === id).help;
    add(d, "turns", { session_id: id, created_at: now(), learner_text: shown, quiet: Boolean(button), words: graded?.[0] === "speaking" ? heard.words : null, spoken: Boolean(heard), unclear: heard && !graded ? unclear(heard) : [], sent, reply, help: [] });
    logErrors(d, reply.corrections, skill, id, own);
    for (const w of sounds) hearSound(d, w);
    markDay(d);
    if (button) {
      d.turns.at(-1).help.push(button);
      return null;
    }
    if (!graded && reply.grade.skill !== "none") graded = [["speaking", "writing"].includes(reply.grade.skill) ? skill : reply.grade.skill, reply.grade.result];
    return graded && s.mode !== "meeting" ? record(d, id, graded[0], s.mode, graded[1], help) : null;
  });
}

// The recogniser misheard, so the correction goes, and the mistake with it unless it was made before.
export const notSaid = (turn_id, c) => save((d) => {
  const turn = find(d, "turns", turn_id), seen = d.errors.find((e) => e.original === c.original.trim() && e.correction === c.corrected.trim());
  turn.reply.corrections = turn.reply.corrections.filter((x) => x.original !== c.original || x.corrected !== c.corrected);
  if (seen && --seen.times_seen < 1) d.errors = d.errors.filter((e) => e !== seen);
  tellLater(d, turn.session_id, `[The recogniser misheard: the learner did not say "${c.original}". Do not bring it up again.]`);
});
export const removeMistake = (id) => save((d) => (d.errors = d.errors.filter((e) => e.id !== id)));

function hearSound(d, w) {
  if (w.score === null) return;
  for (const sound of SOUNDS.filter((x) => x.in_word.test(normalise(w.word)))) {
    const past = d.sounds[sound.id] || { average: 0, count: 0 }, weight = Math.min(past.count, 20);
    d.sounds[sound.id] = { average: (past.average * weight + w.score) / (weight + 1), count: past.count + 1 };
  }
}

function logErrors(d, corrections, skill, session_id, written) {
  for (const c of corrections) {
    const match_key = `${c.original.trim().toLowerCase()}=>${c.corrected.trim().toLowerCase()}`;
    const seen = d.errors.find((e) => e.match_key === match_key);
    if (seen) Object.assign(seen, { times_seen: seen.times_seen + 1, last_seen: now(), reason: c.reason_en });
    else {
      add(d, "errors", {
        match_key, type: c.type, original: c.original.trim(), correction: c.corrected.trim(), reason: c.reason_en, context: fixedSentence(written, c, corrections),
        skill, session_id, times_seen: 1, first_seen: now(), last_seen: now(),
      });
    }
  }
}

// The learner's own sentence with its mistakes fixed, for a flashcard.
function fixedSentence(written, c, corrections) {
  const sentence = written.split(/(?<=[.!?])\s+|\n+/).find((s) => s.includes(c.original.trim()));
  if (!sentence || sentence.length > 160) return c.corrected.trim();
  const fixed = corrections.reduce((s, x) => s.replace(x.original.trim(), () => x.corrected.trim()), sentence.trim());
  return fixed.includes(c.corrected.trim()) ? fixed : c.corrected.trim();
}

/* ---- the plan, written while the tutor and learner chat ---- */

const levelNow = () => BANDS.indexOf(bandFor((level("writing").score + level("speaking").score) / 2));

// Situations not done yet, starting at the learner's level, then easier ones and the next level up.
function nextSituations() {
  const at = levelNow(), done = new Set(db().sessions.map((s) => s.data.situation_id)), far = (s) => Math.abs(BANDS.indexOf(s.band) - at + 0.1);
  return SITUATIONS.filter((s) => !done.has(s.id) && BANDS.indexOf(s.band) <= at + 1).sort((a, b) => far(a) - far(b)).slice(0, 12);
}

// The next grammar at the learner's level, then anything skipped below it, then what they know least well.
function nextGrammar() {
  const { grammar } = db(), at = levelNow();
  const fresh = GRAMMAR.filter((g) => !grammar[g.id]), known = GRAMMAR.filter((g) => grammar[g.id]).sort((a, b) => grammar[a.id].mastery - grammar[b.id].mastery);
  return [...fresh.filter((g) => BANDS.indexOf(g.band) >= at), ...known, ...fresh.filter((g) => BANDS.indexOf(g.band) < at)].slice(0, 6);
}

const planning = new Set();
export const needsPlan = (id) => {
  const s = session(id);
  return s.mode === "lesson" && !s.ended_at && !s.data.plan && !planning.has(id) && (s.data.tries || 0) < 2;
};

export async function plan(id) {
  if (!needsPlan(id)) return;
  planning.add(id);
  try {
    await save((d) => {
      const { data } = find(d, "sessions", id);
      data.tries = (data.tries || 0) + 1;
    });
    const choices = nextGrammar(), situations = nextSituations(), { request, system } = session(id).data;
    const recent = db().sessions.filter((s) => s.mode === "lesson" && s.data.plan).slice(-6).map((s) => s.data.title);
    const made = await ask("lesson", {
      system: [PROMPTS.plan, system], schema: SHAPES.lesson,
      messages: [
        `Prepare the lesson for ${today()}.`, request && `The learner asked for this today: ${request}`,
        `Grammar to choose from:\n${choices.map((g) => `- ${g.id}: ${g.name} (${g.band})`).join("\n")}`,
        situations.length > 0 && `Situations not done yet:\n${situations.map((s) => `- ${s.id}: ${s.name} (${s.band})`).join("\n")}`,
        recent.length > 0 && `Recent lessons, so choose another situation: ${recent.join("; ")}`,
      ].filter(Boolean).join("\n\n"),
    });
    const sheets = goodSheets(made.sheets);
    if (!sheets.length) throw empty();
    await save((d) => {
      const s = find(d, "sessions", id), { data } = s;
      if (s.ended_at) return;
      const first = data.sheets.length + 1, grammar = GRAMMAR.find((g) => g.id === made.grammar_id) || choices[0];
      data.sheets.push(...sheets);
      Object.assign(data, { title: made.title_en, goal: made.goal_en, grammar_id: grammar.id, situation_id: made.situation_id, plan: true, first_planned: first });
      tellLater(d, id, [`[plan] Your lesson plan is ready.\nLesson: ${made.title_en}\nGoal: ${made.goal_en}\nGrammar point: ${grammar.name}`,
        ...sheets.map((s, i) => sheetText(s, first + i)), `Scene to act out at the end: ${made.scene_en}`].join("\n\n"));
    });
  } finally {
    planning.delete(id);
  }
}

/* ---- the end ---- */

// Said enough for there to be something worth keeping.
const spokeEnough = (s) => turnsOf(s.id).filter((t) => t.learner_text !== null && !t.quiet).length >= 2;
export const withoutCards = () => db().sessions.filter((s) => LIVE.includes(s.mode) && s.ended_at && !s.data.cards && spokeEnough(s)).slice(-5);

// Phrases from one lesson that are worth a flashcard, each in a sentence of its own.
export async function pickCards(id) {
  const turns = turnsOf(id), have = db().cards.map((c) => c.pt).slice(-150);
  const made = await ask("cards", {
    system: [PROMPTS.cards, session(id).data.system], schema: SHAPES.cards,
    messages: [
      transcript(id),
      `Corrections made:\n${turns.flatMap((t) => t.reply.corrections).map((c) => `- ${c.original} → ${c.corrected}: ${c.reason_en}`).join("\n") || "None."}`,
      `Already on a card, so leave these out: ${have.join("; ") || "nothing yet"}`,
    ].join("\n\n"),
  });
  const known = new Set(have.map(normalise));
  return save((d) => {
    find(d, "sessions", id).data.cards = made.cards.filter((c) => c.used.trim() && c.example.toLowerCase().includes(c.used.toLowerCase()) && !known.has(normalise(c.pt))).slice(0, 8);
  });
}

const transcript = (id) => turnsOf(id).map((t) => [
  t.learner_text !== null && `Learner: ${t.sent.replace(/\[plan\][\s\S]*?Scene to act out at the end:.*\n*/, "")}`,
  `Tutor: ${t.reply.say.map((p) => p.text).join(" ")}${t.reply.target_pt ? ` [${t.reply.ask}: ${t.reply.target_pt}]` : ""}`,
].filter(Boolean).join("\n")).join("\n\n");

export async function finish(id) {
  const s = session(id), { mode, data } = s;
  if (s.ended_at) return;
  const said = turnsOf(id).filter((t) => t.learner_text !== null && !t.quiet).length;
  let made = null, problem = "";
  const picking = spokeEnough(s) && pickCards(id).catch(() => {}); // the Flashcards page offers to try again
  if (mode === "meeting" && said >= 2) {
    made = await ask("assess", { system: [PROMPTS.assess], schema: SHAPES.assess, messages: transcript(id) }); // without this the first lesson would not fit, so a failure is shown
  } else if (mode !== "meeting" && said >= 3) {
    const grammar = GRAMMAR.find((g) => g.id === data.grammar_id);
    try {
      made = await ask("wrap", {
        system: [PROMPTS.wrap, data.system], schema: SHAPES.wrap,
        messages: `${grammar ? `Grammar point: ${grammar.name}` : "There was no planned grammar point."}\n\n${transcript(id)}`,
      });
    } catch (error) {
      problem = `Your tutor's notes are missing: ${error.message}`; // the corrections and words are already saved
    }
  }
  await picking;
  await save((d) => {
    const mine = find(d, "sessions", id);
    mine.ended_at = now();
    markDay(d);
    if (mode === "meeting") d.learner.met = true;
    if (!made) return;
    mine.data.note = made.note_en;
    mine.data.next = made.next_en;
    add(d, "notes", { created_at: now(), text: made.note_en, next: made.next_en, remember: made.remember_en, session_id: id });
    const place = (skill, score) => {
      const row = d.skills.find((x) => x.skill === skill);
      if (!row.pinned) row.score = Math.min(Math.max(score(row.score), 0), 100);
      return row;
    };
    if (mode === "meeting") {
      for (const skill of SKILLS) {
        const row = place(skill, () => made[skill]);
        Object.assign(row, { band: bandFor(row.score), score_since: d.last_id, band_since: d.last_id });
      }
      d.learner.interests ||= made.interests;
      d.learner.goals ||= made.goals;
      return;
    }
    for (const { skill, change } of made.changes) place(skill, (score) => score + Math.min(Math.max(change, -8), 8));
    if (data.grammar_id && made.grammar_result >= 0) {
      d.grammar[data.grammar_id] = { met_at: d.grammar[data.grammar_id]?.met_at || now(), mastery: Math.min(made.grammar_result, 1) };
    }
  });
  return problem;
}

export const skipMeeting = () => save((d) => (d.learner.met = true));
