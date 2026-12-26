// The learner's data: one record in this browser's IndexedDB, and a copy in memory for reading.
import { BANDS, CAPS, LEVELS, SKILLS } from "./config.js";

export const now = () => new Date().toISOString();
export const today = () => new Date().toLocaleDateString("sv"); // local day as YYYY-MM-DD
export const bandFor = (score) => BANDS[Math.min(Math.floor(score / 20), 4)];

const fresh = () => ({
  version: 1, last_id: 0, learner: null,
  settings: { daily: CAPS.daily, monthly: CAPS.monthly, voice: "", speed: 0, autoplay: true, handsfree: true, quiet: 0 },
  sessions: [], turns: [], errors: [], vocab: [], events: [], usage: [], cards: [], notes: [],
  sounds: {}, grammar: {}, days: {}, azure: { month: "", chars: 0, seconds: 0 }, eleven: { month: "", seconds: 0 },
  skills: SKILLS.map((skill) => {
    const score = LEVELS.seeds[skill];
    return { skill, score, band: bandFor(score), pinned: false, score_since: 0, band_since: 0 };
  }),
});

function complete(saved) {
  const base = fresh();
  return { ...base, ...saved, settings: { ...base.settings, ...saved?.settings }, learner: saved?.learner ? { names: [], ...saved.learner } : null };
}

let connection, copy;
export const db = () => copy;

// Names the learner says: their own first, then people and places in their life. The limits are ElevenLabs's.
export const cleanNames = (list) => [...new Map(list.map((n) => (n || "").replace(/[<>{}[\]\\\s]+/g, " ").trim())
  .filter((n) => n && n.length <= 50 && n.split(/[\s-]+/).length <= 5).map((n) => [n.toLowerCase(), n])).values()].slice(0, 100);
export const knownNames = () => cleanNames([copy.learner?.name, ...(copy.learner?.names || [])]);

export async function open() {
  connection = await new Promise((resolve, reject) => {
    const request = indexedDB.open("ptbr-tutor", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("state");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("This browser is not letting the tutor save anything. Private windows can do this."));
  });
  await reload();
  navigator.storage?.persist?.().catch(() => {}); // asks the browser not to clear it when space runs low
}

const read = (store) => new Promise((resolve, reject) => {
  const request = store.get("tutor");
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export async function reload() {
  copy = complete(await read(connection.transaction("state").objectStore("state")));
}

// One transaction: reads the latest data, changes it, writes it. Nothing is saved if `change` throws,
// and two open tabs cannot overwrite each other. `change` must not wait for anything.
export function save(change) {
  return new Promise((resolve, reject) => {
    const tx = connection.transaction("state", "readwrite"), store = tx.objectStore("state");
    let next, result, problem;
    const request = store.get("tutor");
    request.onsuccess = () => {
      try {
        next = complete(request.result);
        result = change(next);
        store.put(next, "tutor");
      } catch (error) {
        problem = error;
        tx.abort();
      }
    };
    tx.oncomplete = () => {
      copy = next;
      resolve(result);
    };
    tx.onabort = tx.onerror = () => reject(problem || new Error("This browser's storage is full, so that could not be saved."));
  });
}

export function add(d, table, row) {
  row = { id: ++d.last_id, ...row };
  d[table].push(row);
  return row;
}

export function find(d, table, id) {
  const row = d[table].find((r) => r.id === Number(id));
  if (!row) throw new Error("That page is no longer here.");
  return row;
}

export const markDay = (d) => (d.days[today()] = (d.days[today()] || 0) + 1);

// Days practised in a row, counting today only once something is done.
export function streak() {
  const day = new Date();
  if (!copy.days[today()]) day.setDate(day.getDate() - 1);
  let count = 0;
  while (copy.days[day.toLocaleDateString("sv")]) {
    count += 1;
    day.setDate(day.getDate() - 1);
  }
  return count;
}

/* ---- backup ---- */

export const backup = () => JSON.stringify({ app: "ptbr-tutor", saved_at: now(), data: copy });

export async function restore(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch { /* reported below */ }
  if (file?.app !== "ptbr-tutor" || !Array.isArray(file.data?.sessions) || !Array.isArray(file.data?.skills)) {
    throw new Error("That file is not a backup from this tutor.");
  }
  await save((d) => {
    for (const key of Object.keys(d)) delete d[key];
    Object.assign(d, complete(file.data));
  });
}

export const erase = () => save((d) => Object.assign(d, fresh()));
