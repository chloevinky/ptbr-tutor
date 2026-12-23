// Flashcards: the learner approves words and mistakes, then reviews them at growing intervals.
import { add, db, find, markDay, now, save } from "./store.js";

const GAP = "____";

// Words and mistakes not yet turned into cards or skipped, newest first. One session's, or everyone's.
export function waiting(session_id) {
  const here = (row) => !row.card && (!session_id || row.session_id === session_id);
  return [
    ...db().vocab.filter(here).map((v) => ({ table: "vocab", id: v.id, pt: v.word, en: v.meaning, at: v.created_at })),
    ...db().errors.filter((e) => here(e) && e.skill !== "listening").map((e) => ({ table: "errors", id: e.id, pt: e.context || e.correction, en: e.reason, wrong: e.original, at: e.last_seen })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

export const decide = (chosen, skipped) => save((d) => {
  for (const { table, id } of skipped) find(d, table, id).card = "skipped";
  for (const { table, id } of chosen) {
    const row = find(d, table, id);
    row.card = "added";
    const base = { due: now(), interval: 0, ease: 2.5, reps: 0, created_at: now() };
    if (table === "vocab") add(d, "cards", { ...base, kind: "word", pt: row.word, en: row.meaning, example: row.example });
    else {
      const context = row.context || row.correction, at = context.indexOf(row.correction);
      const whole = at < 0 || context === row.correction;
      add(d, "cards", {
        ...base, kind: "fix", pt: context, answer: row.correction, wrong: row.original, en: row.reason,
        front: whole ? "" : context.slice(0, at) + GAP + context.slice(at + row.correction.length),
      });
    }
  }
});

export const due = () => db().cards.filter((c) => c.due <= now()).sort((a, b) => a.due.localeCompare(b.due));

const EASE = [-0.2, -0.15, 0, 0.15];
// Days until the card comes back for each answer: again, hard, good, easy.
export function nextInterval(card, answer) {
  if (answer === 0) return 0;
  if (!card.interval) return answer === 3 ? 4 : 1;
  return Math.min(365, Math.max(card.interval + 1, Math.round(card.interval * [0, 1.2, card.ease, card.ease * 1.3][answer])));
}

export const review = (id, answer) => save((d) => {
  const card = find(d, "cards", id), when = new Date();
  card.interval = nextInterval(card, answer);
  card.ease = Math.max(1.3, card.ease + EASE[answer]);
  card.reps += 1;
  if (card.interval) {
    when.setDate(when.getDate() + card.interval);
    when.setHours(4, 0, 0, 0); // the whole day's cards are ready from early morning
  } else when.setMinutes(when.getMinutes() + 5);
  card.due = when.toISOString();
  markDay(d);
});

export const removeCard = (id) => save((d) => (d.cards = d.cards.filter((c) => c.id !== id)));

// A text file that Anki's File > Import reads directly.
export function ankiFile() {
  const safe = (text) => (text || "").replace(/[\t\r\n]+/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return ["#separator:tab", "#html:true", "#deck:PT-BR Tutor", "#notetype:Basic", ...db().cards.map((c) => (c.kind === "word"
    ? `${safe(c.en)}\t${safe(c.pt)}<br><i>${safe(c.example)}</i>`
    : `${safe(c.front || `Fix this: ${c.wrong}`)}\t${safe(c.pt)}<br>${safe(c.en)}`))].join("\n");
}
