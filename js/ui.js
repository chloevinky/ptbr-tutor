// Building blocks for the pages.
import { decide, waiting } from "./cards.js";
import { LISTENING } from "./config.js";
import { db, save } from "./store.js";
import { canListen, closeEar, say, startListening, watchSpeech } from "./speech.js";

// Builds an element. Text always goes in as text, never as markup.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== "list") node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== ""));
  return node;
}

export const icon = (name, size = 32) => el("img", { src: `img/${name}.svg`, width: size, height: size, alt: "", className: "icon" });
export const box = (title, ...children) => el("section", { className: "box" }, title && el("h2", {}, title), el("div", { className: "in" }, children));
export const button = (label, onclick, className = "") => el("button", { type: "button", className, onclick }, label);
export const link = (href, ...children) => el("a", { href }, children);
export const pt = (text, tag = "span", className = "") => el(tag, { lang: "pt-BR", className }, text);
export const soft = (...children) => el("p", { className: "soft" }, children);
export const statusLine = () => el("p", { className: "status", role: "status" });
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const capital = (text) => text[0].toUpperCase() + text.slice(1);
export const date = (iso) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
export const meter = (share, label) => el("div", { className: "meter", role: "img", ariaLabel: label || `${Math.round(share * 100)}%` },
  share > 0 && el("i", { style: `width:${Math.min(100, Math.max(0, share * 100))}%` }));

let toastTimer;
export function toast(text) {
  if (!text) return;
  const place = document.getElementById("toast");
  place.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (place.textContent = ""), 9000);
}

export const read = async (items, options) => toast(await say(items, options));
export const listen = (...items) => el("button", { type: "button", className: "listen", title: "Listen", ariaLabel: "Listen", onclick: () => read(items) });

// Runs an action with the controls around it switched off, and shows any failure in place.
export async function run(scope, busy, action) {
  const controls = [...scope.querySelectorAll("button, textarea, input, select")].filter((c) => !c.disabled);
  const status = scope.querySelector(".status");
  controls.forEach((c) => (c.disabled = true));
  status.className = "status busy";
  status.textContent = busy;
  try {
    await action();
    status.className = "status";
    status.textContent = "";
  } catch (error) {
    status.className = "status error";
    status.textContent = error.message;
  } finally {
    controls.forEach((c) => (c.disabled = false));
  }
}

export function table(headers, rows, numeric = []) {
  const cls = (i) => (numeric.includes(i) ? "num" : "");
  return el("div", { className: "scroll" }, el("table", {},
    el("thead", {}, el("tr", {}, headers.map((h, i) => el("th", { className: cls(i) }, h)))),
    el("tbody", {}, rows.map((r) => el("tr", {}, r.map((c, i) => el("td", { className: cls(i) }, c)))))));
}

export const field = (label, control, note) => el("div", { className: "field" }, el("label", { htmlFor: control.id }, label), control, note && el("p", { className: "small soft" }, note));

/* ---- microphone ---- */

let current = null; // the microphone on the page
let paused = false; // the learner pressed Pause: it stays shut, whatever the tutor says, until they press the button to talk
export function stopMic() {
  current?.drop();
  current = null;
}

// The tutor and the learner take turns: speech switches the microphone off, and its end gives the learner the floor.
let floor;
watchSpeech((on) => {
  document.getElementById("stop").hidden = !on;
  clearTimeout(floor);
  if (on) current?.pause();
  else floor = setTimeout(() => current?.yourTurn(), 200);
});
document.addEventListener("visibilitychange", () => document.hidden && current?.rest());

// The microphone button. Hands-free, it opens by itself after the tutor speaks and closes when the learner stops talking.
// Pressing it starts a turn, or ends one at once. Pause closes it without sending anything. `options` is asked at every turn.
export function mic(onHeard, options) {
  if (!canListen()) {
    return el("p", { className: "small soft" }, "This browser can't hear you. Use Microsoft Edge, or ", link("#/settings", "connect ElevenLabs"), ".");
  }
  const label = el("span", {}), status = statusLine();
  let state, recording, wanted = false, misses = 0;
  const name = () => {
    label.textContent = { idle: paused ? "Paused. Press to talk" : "Press to talk", starting: "One moment…", on: "Listening…", hearing: "I hear you…", busy: "Checking…" }[state];
    hold.hidden = paused || (!db().settings.handsfree && ["idle", "busy"].includes(state)); // only when there is something to pause
  };
  const set = (next, text = "", error = false) => {
    state = next;
    talk.className = `mic ${next}`;
    talk.disabled = next === "busy";
    name();
    status.className = `status ${error ? "error" : ""}`;
    status.textContent = text;
  };
  async function begin() {
    if (state !== "idle" || !talk.isConnected) return;
    set("starting");
    const mine = {}, { reference, expect } = options();
    recording = mine;
    try {
      const turn = await startListening({
        reference, expect, quiet: reference ? LISTENING.quiet_repeat : db().settings.quiet || LISTENING.quiet, onVoice: () => recording === mine && set("hearing"),
        onEnd: () => recording === mine && set("busy"),
      });
      if (recording !== mine || !talk.isConnected) return turn.cancel();
      Object.assign(mine, turn);
      set("on");
      const heard = await turn.heard;
      if (recording !== mine) return;
      recording = null;
      if (!heard) {
        wanted = false;
        return set("idle", "I stopped listening. Press the button when you want to talk.");
      }
      misses = 0;
      set("idle");
      toast(heard.note);
      await onHeard(heard);
    } catch (error) {
      if (recording !== mine) return;
      recording = null;
      set("idle", error.message, true);
      if (error.nothing && wanted && ++misses < 3) begin(); // a cough or a door
    }
  }
  const pause = () => {
    if (!recording || state === "busy") return; // the microphone is already closed; what was said still counts
    drop();
    set("idle");
  };
  const drop = () => {
    recording?.cancel?.();
    recording = null;
  };
  const talk = el("button", { type: "button", onclick: () => {
    if (state !== "idle") {
      wanted = false; // if nothing was said, do not open again by itself
      return recording?.stop?.();
    }
    paused = false;
    wanted = db().settings.handsfree;
    begin();
  } }, icon("mic", 20), label);
  const hold = button("Pause", () => {
    paused = db().settings.handsfree;
    wanted = false;
    pause();
    closeEar(); // so the browser shows that the microphone is off
    name();
  }, "pause");
  set("idle");
  current = {
    pause, drop,
    rest() {
      wanted = false;
      pause();
      name();
    },
    yourTurn: () => wanted && begin(),
    // The tutor has just said something new, so the learner is next.
    expect: () => (wanted = db().settings.handsfree && !paused),
  };
  return el("div", { className: "mic-area" }, el("div", { className: "mic-row" }, talk, hold), status);
}
export const micNext = () => current?.expect();
export const micNow = () => current?.yourTurn();
export const micRest = () => current?.rest();
export const micUnpause = () => (paused = false);

/* ---- shared panels ---- */

export const fix = (c, extra) => el("div", { className: "fix" }, listen([c.corrected, "pt"], [c.reason_en]),
  el("span", { lang: "pt-BR" }, el("del", {}, c.original), " ", el("ins", {}, c.corrected)), el("p", { className: "small" }, c.reason_en), extra);

// A phrase the way it is learned best: in a sentence, with what the sentence means.
export const phraseCard = (c) => [el("div", {}, pt(c.pt, "b"), ` ${c.en}`), el("div", { lang: "pt-BR", className: "example" }, marked(c.example, c.used)), el("div", { className: "soft" }, c.example_en), c.note && el("div", { className: "small soft" }, c.note)];
export function marked(sentence, used) {
  const at = sentence.toLowerCase().indexOf(used.toLowerCase());
  return at < 0 ? sentence : [sentence.slice(0, at), el("mark", {}, sentence.slice(at, at + used.length)), sentence.slice(at + used.length)];
}

// Cards the tutor picked, for the learner to approve. Nothing is shown when there are none.
export function cardPicker(session_id, done) {
  const list = waiting(session_id).slice(0, 24);
  if (!list.length) return null;
  const ticks = list.map((item, i) => el("input", { type: "checkbox", id: `pick${i}`, checked: true }));
  const place = box("Keep these as flashcards?", soft("Your tutor picked them from what you talked about. Untick anything you don't want."),
    el("ul", { className: "picks" }, list.map((item, i) => el("li", {}, ticks[i], el("label", { htmlFor: `pick${i}` }, phraseCard(item)), listen([item.example, "pt"])))),
    button("Add ticked cards", () => run(place, "Saving…", async () => {
      const chosen = list.filter((_, i) => ticks[i].checked);
      await decide(chosen, list.filter((_, i) => !ticks[i].checked));
      toast(chosen.length ? `${plural(chosen.length, "flashcard")} added.` : "Skipped.");
      done();
    }), "main"), statusLine());
  return place;
}

export const setting = (name, value) => save((d) => (d.settings[name] = value));

export function speedPicker(id = "speed") {
  const pick = el("select", { id, onchange: () => setting("speed", Number(pick.value)) },
    [[0, "Automatic"], [0.6, "0.6×"], [0.7, "0.7×"], [0.8, "0.8×"], [0.9, "0.9×"], [1, "1×"]].map(([value, text]) =>
      el("option", { value, selected: db().settings.speed === value }, text)));
  return pick;
}
