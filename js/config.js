// Every model, price, limit and tuning number lives here.

export const MODEL = "claude-sonnet-5-6";

// USD per million tokens, and USD per web search. Checked 2026-12-23 against
// https://platform.claude.com/docs/en/about-claude/pricing
export const PRICE = { input: 2, output: 10, cache_write: 2.5, cache_read: 0.1, search: 0.01 };

export const CAPS = { daily: 0.5, monthly: 10 }; // USD; the learner can change them in Settings

// max_tokens includes the model's thinking.
export const TASKS = {
  conversation: { effort: "low", max_tokens: 3000 },
  explain: { effort: "low", max_tokens: 4000 },
  writing: { effort: "medium", max_tokens: 8000 },
  recap: { effort: "low", max_tokens: 4000 },
  summary: { effort: "low", max_tokens: 2000 },
  translate: { effort: "low", max_tokens: 3000 },
  reading: { effort: "low", max_tokens: 6000 },
  reading_web: { effort: "low", max_tokens: 8000 },
  reading_grade: { effort: "low", max_tokens: 4000 },
  listening: { effort: "low", max_tokens: 6000 },
  phrases: { effort: "low", max_tokens: 5000 },
  lesson: { effort: "medium", max_tokens: 10000 },
  weekly: { effort: "low", max_tokens: 4000 },
};

export const API = { timeout_seconds: 120, retries: 1, searches: 2, search_tokens: 30000 };

// Recent turns are sent in full and cached; older ones are folded into a summary, `fold` at a time.
export const CONTEXT = { max_turns: 20, fold: 12, recurring_errors: 20, known_vocab: 60 };

// Azure Speech, free tier (F0), per month. The app stops using Azure when these are used up.
export const AZURE_FREE = { chars: 500000, seconds: 5 * 3600 };

export const SKILLS = ["reading", "writing", "listening", "speaking"];
export const BANDS = ["Pre-A1", "A1", "A2", "B1", "B2"];

export const LEVELS = {
  seeds: { reading: 40, writing: 30, listening: 10, speaking: 10 },
  window: 20, // items looked at when judging success
  min_items: 10, // no change before this many items
  update_every: 5, // judge again after this many new items
  raise_above: 0.85,
  lower_below: 0.7,
  band_sessions: 3, // separate sessions past a boundary before the band changes
  help: { english: 0.8, repeat: 0.9, slower: 0.9, ideas: 0.9 }, // pressing these lowers an item's result
};

// [score, value] points; values between them are interpolated.
export const LINES = {
  words: [[0, 3], [20, 6], [40, 10], [60, 15], [80, 21], [100, 28]],
  new_words: [[0, 1], [20, 1], [40, 2], [60, 4], [80, 5], [100, 6]],
  passage: [[0, 2], [20, 4], [40, 6], [60, 10], [80, 14], [100, 18]],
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
  "where which who why with word words you your").split(" "));
