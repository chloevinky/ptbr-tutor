// Flashcards: the learner approves phrases the tutor picked, then reviews them at growing intervals.
import { add, db, find, markDay, now, save } from "./store.js";

const GAP = "____";

// Cards the tutor picked that the learner has not decided on, newest lesson first. One session's, or everyone's.
export const waiting = (session_id) => db().sessions.filter((s) => s.data.cards && (!session_id || s.id === session_id)).reverse()
  .flatMap((s) => s.data.cards.map((c, i) => ({ ...c, session_id: s.id, i })).filter((c) => !c.decided));

export const decide = (chosen, skipped) => save((d) => {
  for (const c of [...chosen, ...skipped]) find(d, "sessions", c.session_id).data.cards[c.i].decided = true;
  for (const { pt, en, used, example, example_en, note } of chosen) {
    const at = example.toLowerCase().indexOf(used.toLowerCase());
    add(d, "cards", {
      kind: "phrase", pt, en, used, example, example_en, note, front: example.slice(0, at) + GAP + example.slice(at + used.length),
      due: now(), interval: 0, ease: 2.5, reps: 0, created_at: now(),
    });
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
  return ["#separator:tab", "#html:true", "#deck:PT-BR Tutor", "#notetype:Basic", ...db().cards.map((c) => (c.kind === "phrase"
    ? `${safe(c.example_en)}<br>${safe(c.front)}\t${safe(c.example)}<br><b>${safe(c.pt)}</b>: ${safe(c.en)}<br>${safe(c.note)}` : c.kind === "word"
    ? `${safe(c.en)}\t${safe(c.pt)}<br><i>${safe(c.example)}</i>`
    : `${safe(c.front || `Fix this: ${c.wrong}`)}\t${safe(c.pt)}<br>${safe(c.en)}`))].join("\n");
}
