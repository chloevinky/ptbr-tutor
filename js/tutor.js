// Every practice mode: what is asked of Claude, how answers are marked, and what is saved.
import { ask } from "./claude.js";
import { BEHAVIOUR, CONTEXT, SKILLS } from "./config.js";
import { GRAMMAR, PAIRS, SOUNDS } from "./content.js";
import { level, record } from "./levels.js";
import { prompt, SHAPES } from "./prompts.js";
import { add, db, find, markDay, now, save, today } from "./store.js";

/* ---- text helpers ---- */

export const normalise = (text) => text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}_\s]/gu, " ").trim().split(/\s+/).join(" ");
const plain = (word) => word.normalize("NFD").replace(/\p{M}/gu, "");

// Lines up what was meant with what was said or typed. Gives the target words, each with what was there instead.
export function compare(target, given) {
  const shown = target.split(/\s+/).filter((w) => normalise(w)), a = shown.map(normalise), b = normalise(given).split(" ").filter(Boolean);
  const cost = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i && j ? 0 : i + j)));
  const swap = (i, j) => (a[i - 1] === b[j - 1] ? 0 : plain(a[i - 1]) === plain(b[j - 1]) ? 0.5 : 1);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) cost[i][j] = Math.min(cost[i - 1][j - 1] + swap(i, j), cost[i - 1][j] + 1, cost[i][j - 1] + 1);
  }
  const words = [];
  let i = a.length, j = b.length, extra = 0;
  while (i || j) {
    if (i && j && cost[i][j] === cost[i - 1][j - 1] + swap(i, j)) {
      words.unshift({ word: shown[i - 1], given: b[j - 1], state: ["right", "accent", "wrong"][swap(i, j) * 2] });
      i--, j--;
    } else if (i && cost[i][j] === cost[i - 1][j] + 1) words.unshift({ word: shown[--i], given: "", state: "missed" });
    else j--, extra++;
  }
  const good = words.reduce((sum, w) => sum + ({ right: 1, accent: 0.75 }[w.state] || 0), 0);
  return { words, extra, result: words.length ? Math.max(0, good - extra * 0.5) / words.length : 0 };
}

/* ---- what Claude is told about the learner ---- */

const topErrors = () => [...db().errors]
  .sort((a, b) => b.times_seen - a.times_seen || b.last_seen.localeCompare(a.last_seen)).slice(0, CONTEXT.recurring_errors);

export function weakSounds() {
  return SOUNDS.map((s) => ({ ...s, ...db().sounds[s.id] })).filter((s) => s.count >= 3 && s.average < 80).sort((a, b) => a.average - b.average);
}

function snapshot() {
  const { learner, vocab } = db();
  if (!learner) throw new Error("Fill in your interests and goals first.");
  const errors = topErrors(), weak = weakSounds();
  return [
    "# This learner",
    "Native language: English.",
    `Interests: ${learner.interests || "not given"}`,
    `Goals: ${learner.goals || "not given"}`,
    ...(weak.length ? [`Weak sounds: ${weak.map((s) => `${s.name} (${s.like})`).join("; ")}`] : []),
    "",
    "## Recurring errors (reuse these in new material)",
    ...(errors.length ? errors.map((e) => `- [${e.type}] ${e.original} → ${e.correction} (seen ${e.times_seen}×)`) : ["None logged yet."]),
    "",
    "## Words met so far (reuse these)",
    vocab.slice(-CONTEXT.known_vocab).reverse().map((v) => v.word).join(", ") || "None logged yet.",
  ].join("\n");
}

function levelText(skill) {
  const l = level(skill), rule = BEHAVIOUR[l.band];
  return [
    "# Level",
    `Skill: ${skill}. Band: ${l.band}. Difficulty: ${Math.round(l.score)} out of 100.`,
    `Language of instruction: ${rule.instruction}`,
    `Correction: ${rule.correction}`,
    `Turn length: ${rule.turn}`,
    `Longest sentence: ${l.words} words.`,
    `New words: at most ${l.new_words}.`,
    `English support: ${{ full: "Fill `reply_en` with an English translation of `reply_pt`.", on_request: "Leave `reply_en` empty; the learner can ask for a translation.", none: "Leave `reply_en` empty." }[l.english]}`,
    `Reply ideas: ${l.beginner ? "Give two in `ideas`, with their English meaning." : "Leave `ideas` empty."}`,
  ].join("\n");
}

const system = (task, skill, snap = snapshot(), extra = "") =>
  [task === "reading_web" ? prompt("reading", "reading_web") : prompt(task), `${snap}\n\n${levelText(skill)}${extra}`];

const recent = (mode) => db().sessions.filter((s) => s.mode === mode && s.data.title).slice(-6).map((s) => s.data.title);
const avoid = (titles) => (titles.length ? `\nChoose a different subject from these recent ones: ${titles.join("; ")}` : "");
const wanted = (topic) => (topic ? `\nThe learner asked for this topic: ${topic}` : "");

/* ---- saving ---- */

const create = (d, mode, data = {}) => add(d, "sessions", { mode, started_at: now(), ended_at: null, summary: "", summarised_to: 0, data }).id;
const addTurn = (d, session_id, learner_text, reply, spoken = false) => add(d, "turns", { session_id, created_at: now(), learner_text, spoken, reply, help: [] });
export const turnsOf = (id, after = 0) => db().turns.filter((t) => t.session_id === id && t.id > after);
export const session = (id) => find(db(), "sessions", id);

function active(id) {
  const s = session(id);
  if (s.ended_at) throw new Error("This session has ended.");
  return s;
}

function logErrors(d, corrections, skill, session_id, written = "") {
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

function logVocab(d, words, session_id) {
  for (const w of words) {
    const match_key = normalise(w.pt);
    if (match_key && !d.vocab.some((v) => v.match_key === match_key)) {
      add(d, "vocab", { match_key, word: w.pt.trim(), meaning: w.en, example: w.example_pt, session_id, created_at: now() });
    }
  }
}

// Ends a session, and ticks off the lesson step it belongs to.
function close(d, id) {
  const s = find(d, "sessions", id);
  s.ended_at ||= now();
  const { lesson_id, step } = s.data;
  if (lesson_id) find(d, "lessons", lesson_id).done[step] = true;
  markDay(d);
}

export const addHelp = (id, kind) => save((d) => {
  const turn = d.turns.findLast((t) => t.session_id === id);
  if (turn && !turn.help.includes(kind)) turn.help.push(kind);
});

/* ---- marking ---- */

// Drops corrections that change nothing or quote words the learner never used.
function cleanCorrections(text, corrections, spoken = false) {
  const written = new Set(normalise(text).split(" "));
  return corrections.filter((c) => {
    const quoted = normalise(c.original).split(" ").filter(Boolean);
    if (spoken && plain(normalise(c.original)) === plain(normalise(c.corrected))) return false; // only an accent or a comma
    return c.original.trim() !== c.corrected.trim() && quoted.length > 0 && quoted.filter((w) => written.has(w)).length * 2 >= quoted.length;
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

/* ---- conversation, questions and writing ---- */

const said = (t) => [t.reply.reply_pt, t.reply.reply_en, ...(t.reply.examples || []).map((e) => e.pt)].filter(Boolean).join("\n");
const asSent = (t) => (t.learner_text === null ? "(The learner opens the session.)" : (t.spoken ? "[spoken] " : "") + t.learner_text);

// The session's summary, and its recent turns as messages. Folds old turns into the summary when there are many.
async function pastTurns(s) {
  let turns = turnsOf(s.id, s.summarised_to), summary = s.summary;
  if (turns.length > CONTEXT.max_turns) {
    const old = turns.splice(0, CONTEXT.fold);
    const lines = old.map((t) => `Learner: ${asSent(t)}\nTutor: ${said(t)}`);
    summary = (await ask("summary", {
      system: [prompt("summary")], schema: SHAPES.summary, messages: `Summary so far:\n${summary || "(none)"}\n\nNew turns:\n${lines.join("\n")}`,
    })).text;
    await save((d) => Object.assign(find(d, "sessions", s.id), { summary, summarised_to: old.at(-1).id }));
  }
  return [summary, turns.flatMap((t) => [{ role: "user", content: asSent(t) }, { role: "assistant", content: said(t) }])];
}

export async function startConversation(topic, spoken) {
  const skill = spoken ? "speaking" : "writing", snap = snapshot();
  const used = db().turns.filter((t) => t.learner_text === null).slice(-5).map((t) => `- ${t.reply.reply_pt}`);
  const reply = await ask("conversation", {
    system: system("conversation", skill, snap), schema: SHAPES.conversation,
    messages: "(The learner opens the session.) Start the scene and give the learner something to answer." + wanted(topic) +
      (used.length ? `\nChoose a different scene from these recent openings:\n${used.join("\n")}` : ""),
  });
  if (!reply.reply_pt.trim()) throw new Error("Claude sent an empty reply. Please try again.");
  return save((d) => {
    const id = create(d, "conversation", { skill, snapshot: snap });
    addTurn(d, id, null, { ...reply, corrections: [] });
    logVocab(d, reply.new_vocab, id);
    return id;
  });
}

export const startPlain = (mode) => save((d) => create(d, mode, { skill: "writing", snapshot: snapshot() }));

export async function sendTurn(id, text, spoken = false) {
  const s = active(id), { mode, data } = s;
  // Each piece of writing is corrected on its own; the other modes remember what was said.
  const [summary, messages] = mode === "writing" ? ["", []] : await pastTurns(s);
  const reply = await ask(mode, {
    system: system(mode, data.skill, data.snapshot, summary ? `\n\n# Session so far\n${summary}` : ""),
    messages: [...messages, { role: "user", content: (spoken && mode === "conversation" ? "[spoken] " : "") + text }], schema: SHAPES[mode],
  });
  if (![reply.reply_pt, reply.reply_en, reply.corrected_text].some((t) => t?.trim())) throw new Error("Claude sent an empty reply. Please try again.");
  // Learners quote mistakes on purpose when asking about them, so questions are never marked.
  const corrections = mode === "explain" ? [] : cleanCorrections(text, reply.corrections, spoken);
  return save((d) => {
    const skill = mode === "conversation" && spoken ? "speaking" : "writing";
    const help = mode === "conversation" ? d.turns.findLast((t) => t.session_id === id)?.help : [];
    const held = mode === "conversation" && level(data.skill).defer;
    addTurn(d, id, text, { ...reply, corrections, held }, spoken);
    logErrors(d, corrections, skill, id, text);
    logVocab(d, reply.new_vocab, id);
    markDay(d);
    return reply.graded ? record(d, id, skill, mode, shareCorrect(text, corrections), help) : null;
  });
}

const translate = async (text) => (await ask("translate", { system: [prompt("translate")], messages: text, schema: SHAPES.translate })).text;

export async function translateLast(id) {
  const t = turnsOf(id).at(-1);
  const reply_en = t.reply.reply_en || await translate(t.reply.reply_pt);
  await save((d) => {
    const saved = find(d, "turns", t.id);
    saved.reply.reply_en = reply_en;
    if (!saved.help.includes("english")) saved.help.push("english");
  });
}

export async function endSession(id) {
  const s = session(id);
  if (s.ended_at) return;
  const held = turnsOf(id).filter((t) => t.reply.held).flatMap((t) => t.reply.corrections);
  let recap;
  if (held.length) {
    try {
      recap = (await ask("recap", {
        system: system("recap", s.data.skill, s.data.snapshot), schema: SHAPES.recap,
        messages: `Corrections from this session:\n${held.map((c) => `- ${c.original} → ${c.corrected} [${c.type}] ${c.reason_en}`).join("\n")}`,
      })).text;
    } catch (error) {
      recap = `The written recap is missing: ${error.message}`; // the corrections themselves are saved
    }
  }
  await save((d) => {
    if (recap) find(d, "sessions", id).data.recap = recap;
    close(d, id);
  });
}

/* ---- reading ---- */

export async function startReading(topic, web) {
  const l = level("reading"), task = web ? "reading_web" : "reading";
  const passage = await ask(task, {
    system: system(task, "reading"), schema: SHAPES[task], search: web,
    messages: `Write a text of about ${l.passage} sentences with 4 comprehension questions. ` +
      `Write the questions in ${l.beginner ? "English" : "Portuguese"}.${wanted(topic || (web && db().learner.interests))}${avoid(recent("reading"))}`,
  });
  if (!passage.questions.length || !passage.text_pt.trim()) throw new Error("Claude sent an incomplete text. Please try again.");
  if (!/^https:\/\//.test(passage.source_url)) passage.source_url = "";
  return save((d) => {
    const id = create(d, "reading", { title: passage.title, passage });
    logVocab(d, passage.new_vocab, id);
    return id;
  });
}

export async function translateReading(id) {
  const translation = await translate(active(id).data.passage.text_pt);
  await save((d) => Object.assign(find(d, "sessions", id).data, { translation }));
}

export async function gradeReading(id, answers) {
  const { passage, translation } = active(id).data;
  const grades = passage.questions.map(() => ({ result: 0, feedback: "" }));
  const answered = answers.flatMap((a, i) => (a.trim() ? [i] : []));
  let corrections = [];
  if (answered.length) {
    const sheet = answered.map((i) => `Question ${i + 1}: ${passage.questions[i].question}\n` +
      `Expected: ${passage.questions[i].expected_answer}\nLearner's answer: ${answers[i]}`).join("\n\n");
    const graded = await ask("reading_grade", {
      system: system("reading_grade", "reading"), schema: SHAPES.reading_grade, messages: `Text:\n${passage.text_pt}\n\n${sheet}`,
    });
    for (const i of answered) {
      const grade = graded.grades.findLast((g) => g.number === i + 1);
      if (!grade) throw new Error("Claude did not mark every answer. Please try again.");
      grades[i] = { result: Math.min(Math.max(grade.result, 0), 1), feedback: grade.feedback };
    }
    corrections = cleanCorrections(answers.join("\n"), graded.corrections);
  }
  return save((d) => {
    Object.assign(find(d, "sessions", id).data, { answers, grades, corrections });
    let notice = null;
    for (const g of grades) notice = record(d, id, "reading", "reading", g.result, translation ? ["english"] : []) || notice;
    logErrors(d, corrections, "writing", id, answers.join("\n")); // mistakes in the answers do not lower the reading result
    close(d, id);
    return notice;
  });
}

/* ---- listening ---- */

export async function startListen(mode, topic, lesson) {
  const l = level("listening"), size = Math.max(2, Math.min(8, l.passage));
  const passage = await ask("listening", {
    system: system("listening", "listening"), schema: SHAPES.listening,
    messages: `Write a passage of ${size} sentences with ${mode === "dictation" ? "2" : "4"} questions. ` +
      `Write the questions and options in ${l.beginner ? "English" : "Portuguese"}.${wanted(topic)}${avoid([...recent("story"), ...recent("dictation")])}`,
  });
  passage.questions = passage.questions.filter((q) => q.options.length > 1 && q.options[q.answer] !== undefined);
  if (!passage.lines.length || (mode === "story" && !passage.questions.length)) throw new Error("Claude sent an incomplete passage. Please try again.");
  return save((d) => {
    const id = create(d, mode, { title: passage.title_en, ...passage, results: [], help: [], ...lesson });
    logVocab(d, passage.new_vocab, id);
    return id;
  });
}

export const noteHelp = (id, kind) => save((d) => {
  const { data } = find(d, "sessions", id);
  if (!data.help.includes(kind)) data.help.push(kind);
});

export async function markLine(id, typed) {
  const { lines, results, help } = active(id).data, { pt } = lines[results.length], { words, result } = compare(pt, typed);
  return save((d) => {
    const s = find(d, "sessions", id);
    s.data.results.push({ typed, words, result });
    s.data.help = [];
    logErrors(d, words.filter((w) => w.state === "wrong").map((w) => ({
      original: w.given, corrected: normalise(w.word), type: "misheard", reason_en: `Heard in: "${pt}"`,
    })), "listening", id);
    if (s.data.results.length === lines.length) close(d, id);
    return record(d, id, "listening", "dictation", result, help);
  });
}

export async function markStory(id, answers) {
  const { questions, help } = active(id).data;
  return save((d) => {
    Object.assign(find(d, "sessions", id).data, { answers });
    let notice = null;
    questions.forEach((q, i) => (notice = record(d, id, "listening", "story", Number(answers[i] === q.answer), help) || notice));
    close(d, id);
    return notice;
  });
}

const shuffled = (items) => items.map((item) => [Math.random(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);

// Pairs the learner confused last time come first.
export const startPairs = () => save((d) => {
  const last = d.sessions.findLast((s) => s.mode === "pairs" && s.ended_at)?.data;
  const missed = new Set(last?.rounds.filter((r, i) => last.results[i] !== r.play).map((r) => r.pair));
  const order = shuffled(PAIRS.map((_, i) => i)).sort((a, b) => missed.has(b) - missed.has(a)).slice(0, 10);
  return create(d, "pairs", { title: "Which word?", rounds: shuffled(order).map((pair) => ({ pair, play: Math.round(Math.random()) })), results: [] });
});

export async function markPair(id, answer) {
  const { rounds, results } = active(id).data, right = rounds[results.length].play === answer;
  return save((d) => {
    const s = find(d, "sessions", id);
    s.data.results.push(answer);
    if (s.data.results.length === rounds.length) close(d, id);
    return record(d, id, "listening", "pairs", Number(right));
  });
}

/* ---- speaking ---- */

export async function startRepeat(topic) {
  const set = await ask("phrases", {
    system: system("phrases", "speaking"), schema: SHAPES.phrases, messages: `Write 10 phrases.${wanted(topic)}${avoid(recent("repeat"))}`,
  });
  if (!set.phrases.length) throw new Error("Claude sent no phrases. Please try again.");
  return save((d) => create(d, "repeat", { title: set.title_en, phrases: set.phrases, at: 0, results: [] }));
}

export const startSound = (sound_id) => save((d) => {
  const sound = SOUNDS.find((s) => s.id === sound_id);
  const phrases = [...sound.words, ...sound.lines].map(([pt, en]) => ({ pt, en }));
  return create(d, "sound", { title: sound.name, sound: sound_id, phrases, at: 0, results: [] });
});

// Marks one try. The first try at each phrase counts towards the level; every scored try updates the sounds.
export async function markPhrase(id, heard, help) {
  const { phrases, at, results } = active(id).data, first = !results[at];
  let words, result;
  if (heard.words) {
    ({ words } = heard);
    result = heard.score / 100;
  } else {
    const matched = compare(phrases[at].pt, heard.text);
    result = matched.result;
    words = matched.words.map((w) => ({ word: w.word, score: ["right", "accent"].includes(w.state) ? 100 : 0, missed: w.state === "missed" }));
  }
  const attempt = { heard: heard.text, words, result, scored: Boolean(heard.words) };
  const notice = await save((d) => {
    const s = find(d, "sessions", id);
    if (first || result > s.data.results[at].result) s.data.results[at] = attempt;
    if (attempt.scored) {
      for (const w of words.filter((x) => !x.missed)) {
        const spelling = normalise(w.word);
        for (const sound of SOUNDS.filter((x) => x.in_word.test(spelling))) {
          const past = d.sounds[sound.id] || { average: 0, count: 0 }, weight = Math.min(past.count, 20);
          d.sounds[sound.id] = { average: (past.average * weight + w.score) / (weight + 1), count: past.count + 1 };
        }
      }
    }
    return first ? record(d, id, "speaking", s.mode, result, help) : null;
  });
  return { attempt, notice };
}

export const nextPhrase = (id) => save((d) => {
  const s = find(d, "sessions", id);
  s.data.results[s.data.at] ||= null;
  s.data.at += 1;
  if (s.data.at >= s.data.phrases.length) close(d, id);
});

/* ---- gap-fill quizzes: lesson review and grammar ---- */

export async function markGap(id, answer) {
  const { questions, results, grammar_id } = active(id).data, right = questions[results.length].answer === answer;
  return save((d) => {
    const s = find(d, "sessions", id);
    s.data.results.push(answer);
    if (s.data.results.length === questions.length) {
      const score = s.data.results.filter((a, i) => a === questions[i].answer).length / questions.length;
      if (grammar_id) d.grammar[grammar_id] = { met_at: d.grammar[grammar_id]?.met_at || now(), mastery: score };
      close(d, id);
    }
    return record(d, id, "writing", "quiz", Number(right));
  });
}

/* ---- the daily lesson ---- */

export const STEPS = ["review", "grammar", "listening", "speaking"];
export const todaysLesson = () => db().lessons.findLast((l) => l.date === today());

const goodGaps = (gaps) => gaps.filter((g) => g.sentence.includes("____") && g.options.length > 1 && g.options[g.answer] !== undefined);

// Grammar the learner has not met yet, or else the point they know least well.
function nextGrammar() {
  const { grammar } = db();
  return GRAMMAR.find((g) => !grammar[g.id]) || [...GRAMMAR].sort((a, b) => grammar[a.id].mastery - grammar[b.id].mastery)[0];
}

export async function prepareLesson() {
  if (todaysLesson()) return;
  await weeklyReview().catch(() => {}); // the lesson matters more than the note
  const topic = nextGrammar(), speaking = level("speaking"), listening = level("listening");
  const plan = await ask("lesson", {
    system: system("lesson", "writing"), schema: SHAPES.lesson,
    messages: [
      `Plan the lesson for ${today()}.`,
      `Grammar point: ${topic.name} (${topic.band}).`,
      `Speaking level: ${speaking.band}, at most ${speaking.words} words in each speaking phrase.`,
      `Listening level: ${listening.band}, at most ${listening.words} words in a sentence.`,
      `Earlier grammar: ${GRAMMAR.filter((g) => db().grammar[g.id]).map((g) => g.name).join("; ") || "none yet"}.`,
      `Recent listening scenes to avoid: ${db().lessons.slice(-5).map((l) => l.plan.listening_topic).join("; ") || "none"}.`,
    ].join("\n"),
  });
  plan.review = goodGaps(plan.review);
  plan.grammar.exercises = goodGaps(plan.grammar.exercises);
  if (!plan.grammar.exercises.length || !plan.speaking.length) throw new Error("Claude sent an incomplete lesson. Please try again.");
  await save((d) => {
    if (!d.lessons.some((l) => l.date === today())) {
      add(d, "lessons", { date: today(), grammar: topic, plan, done: { review: !plan.review.length } });
    }
  });
}

// Opens one step of today's lesson, or the session already started for it.
export async function openStep(step) {
  const lesson = todaysLesson(), { plan, grammar } = lesson, link = { lesson_id: lesson.id, step };
  const started = db().sessions.findLast((s) => s.data.lesson_id === lesson.id && s.data.step === step);
  if (started) return started.id;
  if (step === "listening") return startListen("story", plan.listening_topic, link);
  const data = {
    review: { title: "Warm-up", questions: plan.review },
    grammar: { title: grammar.name, grammar_id: grammar.id, explanation: plan.grammar.explanation_en, examples: plan.grammar.examples, questions: plan.grammar.exercises },
    speaking: { title: grammar.name, phrases: plan.speaking, at: 0 },
  }[step];
  return save((d) => create(d, step === "speaking" ? "repeat" : "quiz", { ...data, results: [], ...link }));
}

/* ---- once a week ---- */

async function weeklyReview() {
  const since = db().notes.at(-1)?.created_at || "", week = new Date(Date.now() - 7 * 864e5).toISOString();
  const events = db().events.filter((e) => e.created_at > (since > week ? since : week));
  if (since > week || events.length < 20) return;
  const lines = SKILLS.map((skill) => {
    const mine = events.filter((e) => e.skill === skill), average = mine.reduce((sum, e) => sum + e.result, 0) / mine.length;
    const l = level(skill);
    return `- ${skill}: ${mine.length} items${mine.length ? `, ${Math.round(average * 100)}% success` : ""}, now ${l.band} at ${Math.round(l.score)}`;
  });
  const errors = db().errors.filter((e) => e.last_seen > week).map((e) => `- [${e.type}, ${e.skill}] ${e.original} → ${e.correction} (seen ${e.times_seen}×)`);
  const review = await ask("weekly", {
    system: [prompt("weekly"), snapshot()], schema: SHAPES.weekly,
    messages: `Results from the last seven days:\n${lines.join("\n")}\n\nMistakes this week:\n${errors.slice(-40).join("\n") || "none"}`,
  });
  await save((d) => {
    for (const { skill, change } of review.changes) {
      const row = d.skills.find((s) => s.skill === skill);
      if (!row.pinned) row.score = Math.min(Math.max(row.score + Math.min(Math.max(change, -5), 5), 0), 100);
    }
    add(d, "notes", { created_at: now(), text: review.note_en });
  });
}
