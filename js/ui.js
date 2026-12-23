// Building blocks for the pages.
import { decide, waiting } from "./cards.js";
import { db, save } from "./store.js";
import { canListen, say, startListening } from "./speech.js";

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

let activeMic = null;
export function stopMic() {
  activeMic?.cancel();
  activeMic = null;
}

// Hold it to talk, or press once to start and again to stop. Works from the keyboard too.
// `options` is asked each time, so the language can change without drawing the button again.
export function mic(onHeard, options) {
  if (!canListen()) {
    return el("p", { className: "small soft" }, "This browser can't hear you. Use Microsoft Edge, or ", link("#/settings", "connect Azure Speech"), ".");
  }
  const label = el("span", {}, "Hold to talk"), status = statusLine();
  let state = "idle", recording, pressedAt = 0, limit;
  const set = (next, text = "", error = false) => {
    state = next;
    talk.className = `mic ${next}`;
    talk.disabled = next === "busy";
    label.textContent = { idle: "Hold to talk", starting: "One moment…", on: "Listening…", busy: "Checking…" }[next];
    status.className = `status ${error ? "error" : ""}`;
    status.textContent = text;
  };
  async function begin() {
    if (state !== "idle") return;
    stopMic();
    set("starting");
    try {
      recording = await startListening(options());
    } catch (error) {
      return set("idle", error.message, true);
    }
    if (!talk.isConnected) return recording.cancel();
    activeMic = recording;
    set("on", pressedAt ? "Let go when you finish." : "Press again when you finish.");
    limit = setTimeout(finish, 28000); // the longest recording that can be scored is 30 seconds
  }
  async function finish() {
    if (state !== "on") return;
    clearTimeout(limit);
    activeMic = null;
    set("busy");
    try {
      const heard = await recording.stop();
      set("idle");
      await onHeard(heard);
    } catch (error) {
      set("idle", error.message, true);
    }
  }
  const release = () => {
    const held = pressedAt && Date.now() - pressedAt > 400;
    pressedAt = 0;
    if (state === "on" && held) finish();
    else if (state === "on") status.textContent = "Press again when you finish.";
  };
  const talk = el("button", {
    type: "button", className: "mic idle",
    onpointerdown: (e) => {
      if (e.button) return;
      talk.setPointerCapture?.(e.pointerId);
      if (state === "on") return finish();
      pressedAt = Date.now();
      begin();
    },
    onpointerup: release, onpointercancel: release,
    oncontextmenu: (e) => e.preventDefault(),
    onclick: (e) => { if (!e.detail) (state === "on" ? finish : begin)(); }, // from the keyboard
  }, icon("mic", 20), label);
  return el("div", { className: "mic-area" }, talk, status);
}

/* ---- shared panels ---- */

export const words = (list) => el("ul", { className: "words" }, list.map((w) => el("li", {},
  listen([w.pt, "pt"], [w.example_pt, "pt"]), pt(w.pt, "b"), ` ${w.en}`, w.example_pt && pt(w.example_pt, "div", "small soft"))));

export const fix = (c) => el("div", { className: "fix" }, listen([c.corrected, "pt"], [c.reason_en]),
  el("span", { lang: "pt-BR" }, el("del", {}, c.original), " ", el("ins", {}, c.corrected)), el("p", { className: "small" }, c.reason_en));

// New words and mistakes to approve as flashcards. Nothing is shown when there are none.
export function cardPicker(session_id, done) {
  const list = waiting(session_id).slice(0, 30);
  if (!list.length) return null;
  const ticks = list.map((item, i) => el("input", { type: "checkbox", id: `pick${i}`, checked: true }));
  const place = box("Keep these as flashcards?", soft("Untick anything you don't want."),
    el("ul", { className: "picks" }, list.map((item, i) => el("li", {}, ticks[i], el("label", { htmlFor: `pick${i}` }, pt(item.pt, "b"), " ", el("span", { className: "small" }, item.en))))),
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
