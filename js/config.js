// Every model, price, limit and tuning number lives here.

// USD per million tokens. Checked 2026-12-23 against https://platform.claude.com/docs/en/about-claude/pricing
// Haiku's prices are for prompts up to 100,000 tokens; CONTEXT.turns keeps every prompt far below that.
const HAIKU = { model: "claude-haiku-5-5", input: 0.1, output: 0.5, cache_write: 0.125, cache_read: 0.01 };
const SONNET = { model: "claude-sonnet-5-6", input: 2, output: 10, cache_write: 2.5, cache_read: 0.1 };

export const CAPS = { daily: 0.5, monthly: 10 }; // USD; the learner can change them in Settings

// Haiku does everything said in a lesson. Sonnet does the two jobs that shape everything after them.
// max_tokens includes the model's thinking.
export const TASKS = {
  tutor: { ...HAIKU, effort: "medium", max_tokens: 8000 }, // every reply in a lesson; at "low" it corrected things that were right
  wrap: { ...HAIKU, effort: "medium", max_tokens: 6000 }, // notes at the end of a lesson
  cards: { ...HAIKU, effort: "medium", max_tokens: 6000 }, // flashcards from a lesson
  lesson: { ...SONNET, effort: "medium", max_tokens: 12000 }, // the sheets for one lesson
  assess: { ...SONNET, effort: "medium", max_tokens: 5000 }, // the level, once, after the first meeting
};

// Seconds, for listening to the learner.
export const LISTENING = {
  quiet: 2, quiet_repeat: 1.2, // a pause this long ends the turn; learners stop to think, so it is generous
  idle: 25, // nobody speaks: stop listening
  longest: 55, longest_scored: 28, // Azure takes 60, or 30 when it scores the sounds
  doubt: 0.55, // ElevenLabs less certain of a word than this: the tutor is told it may be misheard
  doubt_name: 0.75, // any word less certain than this may be a name it does not know: listen again for the learner's own names
  sure: { pt: 0.75, en: 0.8 }, // Azure this confident in the expected language: do not try the other one
  expected: { pt: 0.2, en: 0.1 }, // head start for the expected language; people learning Portuguese mostly speak it
  busy: [700, 1500, 3000], // milliseconds before asking a busy service again
};

export const API = { timeout_seconds: 120, retries: 1 };

export const CONTEXT = { turns: 80, recurring_errors: 20, known_vocab: 60, notes: 4 };

// Azure Speech, free tier (F0), per month. The app stops using Azure when these are used up.
export const AZURE_FREE = { chars: 500000, seconds: 5 * 3600 };
// ElevenLabs Scribe v3, free plan, per month. ElevenLabs itself stops there; this is only for the Costs page.
export const ELEVEN_FREE = { seconds: 4.5 * 3600 };

export const SKILLS = ["reading", "writing", "listening", "speaking"];
export const BANDS = ["Pre-A1", "A1", "A2", "B1", "B2"];

export const MEETING_SPEED = 0.9; // how fast the voice speaks before the level is known

export const LEVELS = {
  seeds: { reading: 40, writing: 30, listening: 10, speaking: 10 },
  window: 20, // items looked at when judging success
  min_items: 10, // no change before this many items
  update_every: 5, // judge again after this many new items
  raise_above: 0.85,
  lower_below: 0.7,
  band_sessions: 3, // separate sessions past a boundary before the band changes
  help: { english: 0.8, repeat: 0.9, slower: 0.9, stuck: 0.8 }, // pressing these lowers an item's result
};

// [score, value] points; values between them are interpolated.
export const LINES = {
  words: [[0, 3], [20, 6], [40, 10], [60, 15], [80, 21], [100, 28]],
  new_words: [[0, 1], [20, 1], [40, 2], [60, 4], [80, 5], [100, 6]],
};

const BEGINNER = {
  instruction: "Explain in English. Give every example in Portuguese.",
  correction: "Correct at once: the corrected sentence and a one-line reason.",
  turn: "One short sentence.",
  defer: false,
};
export const BEHAVIOUR = {
  "Pre-A1": BEGINNER,
  A1: BEGINNER,
  A2: {
    instruction: "Use mostly Portuguese. Use English only when the learner asks for it.",
    correction: "Recast the mistake at once. When the learner is stuck, give a hint before the answer.",
    turn: "Two or three sentences.",
    defer: false,
  },
  B1: {
    instruction: "Use Portuguese only.",
    correction: "Do not mention mistakes in the reply. Still list them in `corrections`; the app shows them at the end of the session.",
    turn: "Free conversation at natural length.",
    defer: true,
  },
  B2: {
    instruction: "Use Portuguese only.",
    correction: "Do not mention mistakes in the reply. Still list them in `corrections`, including phrasing that is grammatical but unnatural; the app shows them at the end of the session.",
    turn: "Debate and natural adult conversation.",
    defer: true,
  },
};

// Common words, used only to tell which voice should read a piece of text.
export const PORTUGUESE = new Set(("ali ao aqui bem boa bom com como da das de dia dos ela elas ele eles em essa esse esta este está estão eu " +
  "foi gente isso já mais mas meu minha muito na nas nos não nós o obrigada obrigado oi onde os para pela pelo por porque pra quais qual " +
  "quando que quem seu sim sua são também tem ter um uma você vocês é").split(" "));
export const ENGLISH = new Set(("after an and are at be because before but by did does don't for from good has have he her here his how i if in " +
  "is it it's its mean means my not of on or right she that the their then there these they this those to use used was we were what when " +
  "where which who why with word words you your wait sorry yes").split(" "));
