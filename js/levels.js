// Skill scores: every graded item moves them, and they set how hard the next material is.
import { BANDS, BEHAVIOUR, LEVELS, LINES } from "./config.js";
import { add, db, markDay, now } from "./store.js";

function line(points, score) {
  for (let i = 1; i < points.length; i++) {
    const [[x0, y0], [x1, y1]] = [points[i - 1], points[i]];
    if (score <= x1) return y0 + ((y1 - y0) * (score - x0)) / (x1 - x0);
  }
  return points.at(-1)[1];
}

export function level(skill) {
  const { score, band, pinned } = db().skills.find((s) => s.skill === skill);
  return {
    skill, score, band, pinned,
    words: Math.round(line(LINES.words, score)),
    new_words: Math.round(line(LINES.new_words, score)),
    passage: Math.round(line(LINES.passage, score)),
    english: score < 35 ? "full" : score < 60 ? "on_request" : "none",
    speed: score < 40 ? 0.7 + (0.1 * score) / 40 : score < 60 ? 0.85 : 1,
    beginner: ["Pre-A1", "A1"].includes(band),
    defer: BEHAVIOUR[band].defer,
  };
}

function step(success) {
  if (success > LEVELS.raise_above) return success >= 0.95 ? 3 : success >= 0.9 ? 2 : 1;
  if (success < LEVELS.lower_below) return success < 0.5 ? -3 : success < 0.6 ? -2 : -1;
  return 0;
}

// Stores one graded item, moves the score, and returns a notice if the band changed.
export function record(d, session_id, skill, mode, result, help = []) {
  for (const item of new Set(help)) result *= LEVELS.help[item];
  result = Math.min(Math.max(result, 0), 1);
  const row = d.skills.find((s) => s.skill === skill);
  const event = add(d, "events", { session_id, skill, mode, result, help, score_after: row.score, created_at: now() });
  markDay(d);
  if (row.pinned) return null;

  const results = d.events.filter((e) => e.skill === skill && e.id > row.score_since).map((e) => e.result);
  if (results.length >= LEVELS.min_items && (results.length - LEVELS.min_items) % LEVELS.update_every === 0) {
    const recent = results.slice(-LEVELS.window);
    const success = Number((recent.reduce((a, b) => a + b, 0) / recent.length).toFixed(6));
    row.score = Math.min(Math.max(row.score + step(success), 0), 100);
    event.score_after = row.score;
  }

  // The band moves once enough separate sessions in a row finished past its edge.
  const finished = new Map(); // session -> score after its latest item
  for (const e of d.events) {
    if (e.skill !== skill || e.id <= row.band_since) continue;
    finished.delete(e.session_id);
    finished.set(e.session_id, e.score_after);
  }
  const scores = [...finished.values()].slice(-LEVELS.band_sessions);
  if (scores.length < LEVELS.band_sessions) return null;
  const index = BANDS.indexOf(row.band), old = row.band;
  if (index < 4 && scores.every((s) => s >= (index + 1) * 20)) row.band = BANDS[index + 1];
  else if (index > 0 && scores.every((s) => s < index * 20)) row.band = BANDS[index - 1];
  else return null;
  row.band_since = event.id;
  return `Your ${skill} level is now ${row.band}. It was ${old}.`;
}
