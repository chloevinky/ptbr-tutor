"use strict";

const main = document.getElementById("main");
const MODES = {
  conversation: ["Conversation", "Play out an everyday scene in Portuguese."],
  explain: ["Explain", "Ask about grammar or vocabulary, answered in English."],
  reading: ["Reading", "Read a short text and answer questions about it."],
  writing: ["Writing", "Write something and get it corrected."],
};
let state;

/* ---- helpers ---- */

// Builds an element. Text always goes in as text, never as markup.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== "list") node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

async function api(path, method = "GET", body) {
  if (browserTutor) return browserTutor.api(path, method, body);
  let response;
  try {
    response = await fetch("/api" + path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("The tutor app is not running. Start it again with start.bat.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || (response.status === 422 ? "That text is empty or too long." : "Something went wrong in the app."));
  }
  return data;
}

async function refresh() {
  state = await api("/state");
  document.getElementById("spend").textContent =
    `$${state.spend.today.toFixed(3)} today, $${state.spend.month.toFixed(2)} this month`;
  const banner = document.getElementById("banner");
  banner.hidden = state.key_found;
  banner.textContent = browserTutor ? state.learner ? "Add your Claude API key in Settings to start." : "Add your Claude API key below to start."
    : "No Claude API key found. Add ANTHROPIC_API_KEY to the .env file, then restart the app.";
}

let toastTimer;
function toast(text) {
  const box = document.getElementById("toast");
  box.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.textContent = ""), 8000);
}

// Runs an action with its buttons disabled, and shows any failure in place.
async function run(scope, busyText, action) {
  const controls = [...scope.querySelectorAll("button, textarea, input")].filter((c) => !c.disabled);
  const status = scope.querySelector(".status");
  controls.forEach((c) => (c.disabled = true));
  status.className = "status soft";
  status.textContent = busyText;
  try {
    await action();
    status.textContent = "";
  } catch (error) {
    status.className = "status error";
    status.textContent = error.message;
  } finally {
    controls.forEach((c) => (c.disabled = false));
    refresh().catch(() => {});
  }
}

const statusLine = () => el("p", { className: "status", role: "status" });
const date = (iso) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
const heading = (title, text) => el("div", { className: "intro" }, el("h1", {}, title), text && el("p", { className: "soft" }, text));

function table(headers, rows, numeric = []) {
  const cls = (i) => (numeric.includes(i) ? "num" : "");
  return el("div", { className: "scroll" }, el("table", {},
    el("thead", {}, el("tr", {}, headers.map((h, i) => el("th", { className: cls(i) }, h)))),
    el("tbody", {}, rows.map((r) => el("tr", {}, r.map((c, i) => el("td", { className: cls(i) }, c)))))));
}

/* ---- voice ---- */

const audio = new Audio();
const stopButton = document.getElementById("stop");
const voiceButton = document.getElementById("voice");
let voiceOn = localStorage.getItem("voice") !== "off";
let speaking = 0; // changes whenever speech is stopped or replaced
let finishClip = () => {};
let speakOnOpen = null; // a session that was just started, to read aloud when it opens

function hush() {
  speaking += 1;
  audio.pause();
  browserTutor?.hush();
  finishClip();
  stopButton.hidden = true;
}

async function clip(segment) {
  const response = await fetch("/api/speech", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(segment),
  });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "The voice is not working.");
  return URL.createObjectURL(await response.blob());
}

function play(url) {
  return new Promise((resolve, reject) => {
    finishClip = resolve;
    audio.onended = resolve;
    audio.onerror = () => reject(new Error("The sound could not be played."));
    audio.src = url;
    audio.play().catch((e) => {
      if (e.name === "NotAllowedError") reject(new Error("Your browser blocked the sound. Press Listen to hear it."));
      else if (e.name !== "AbortError") reject(e);
    });
  }).finally(() => URL.revokeObjectURL(url));
}

// Reads [text, language] pairs in order. The next piece is made while the current one plays.
async function say(items) {
  hush();
  const mine = speaking;
  stopButton.hidden = false;
  try {
    const wanted = items.filter(([text]) => text?.trim()).map(([text, lang = "auto"]) => ({ text, lang }));
    if (browserTutor) return await browserTutor.speak(wanted, () => mine !== speaking);
    const parts = await api("/speech/segments", "POST", { items: wanted });
    let next = parts.length ? clip(parts[0]) : null;
    for (let i = 0; i < parts.length; i++) {
      const url = await next;
      if (mine !== speaking) return;
      next = i + 1 < parts.length ? clip(parts[i + 1]) : null;
      next?.catch(() => {}); // reported when its turn comes
      await play(url);
      if (mine !== speaking) return;
    }
  } catch (error) {
    if (mine === speaking) toast(error.message);
  } finally {
    if (mine === speaking) stopButton.hidden = true;
  }
}

const listen = (...items) => el("button", { type: "button", className: "listen", onclick: () => say(items) }, "Listen");
const fixSpeech = (c) => [[c.corrected, "pt"], [c.reason_en]];

function messageSpeech(t, mode) {
  const { corrected_text, reply_pt, reply_en } = t.reply;
  const pt = [reply_pt, "pt"], en = [reply_en];
  return [[corrected_text, "pt"], ...(mode === "explain" ? [en, pt] : [pt, en])];
}

// What to read when something new arrives.
function newSpeech(s, path) {
  if (path === "/english") return [[s.data.translation || s.turns.at(-1)?.reply.reply_en]];
  if (path === "/end") return [[s.data.recap]];
  if (path === "/answers") return s.data.grades.map((g) => [g.feedback]).concat((s.data.corrections || []).flatMap(fixSpeech));
  if (s.mode === "reading") return [[s.data.passage.title, "pt"], [s.data.passage.text_pt, "pt"]];
  const last = s.turns.at(-1);
  return last ? [...messageSpeech(last, s.mode), ...last.reply.corrections.flatMap(fixSpeech)] : [];
}

function showNew(s, path, answers) {
  if (location.hash !== `#/session/${s.id}`) return;
  showSession(s, answers);
  if (voiceOn) say(newSpeech(s, path));
}

function showVoice() {
  voiceButton.textContent = voiceOn ? "Voice on" : "Voice off";
  voiceButton.setAttribute("aria-pressed", voiceOn);
}
voiceButton.addEventListener("click", () => {
  voiceOn = !voiceOn;
  localStorage.setItem("voice", voiceOn ? "on" : "off");
  if (!voiceOn) hush();
  showVoice();
});
stopButton.addEventListener("click", hush);
showVoice();

/* ---- pages ---- */

function profileForm(button, done) {
  const interests = el("textarea", { id: "interests", rows: 3, maxLength: 1000, value: state.learner?.interests || "" });
  const goals = el("textarea", { id: "goals", rows: 3, maxLength: 1000, value: state.learner?.goals || "" });
  const form = el("form", {
    onsubmit: (e) => {
      e.preventDefault();
      run(form, "Saving…", async () => {
        await api("/learner", "PUT", { interests: interests.value, goals: goals.value });
        await refresh();
        done();
      });
    },
  },
    el("div", { className: "field" }, el("label", { htmlFor: "interests" }, "What are you interested in?"), interests),
    el("div", { className: "field" }, el("label", { htmlFor: "goals" }, "What do you want to use Portuguese for?"), goals),
    el("button", {}, button), statusLine());
  return form;
}

// Hosted page only: the key is kept in this browser.
function keyForm() {
  const key = el("input", { type: "password", id: "key", autocomplete: "off", spellcheck: false, placeholder: "sk-ant-…" });
  const form = el("form", {
    onsubmit: (e) => {
      e.preventDefault();
      run(form, "Saving…", async () => {
        const removed = !key.value.trim();
        if (removed && !confirm("Remove the saved key from this browser?")) return;
        browserTutor.setKey(key.value);
        key.value = "";
        toast(removed ? "The key was removed from this browser." : "The key is saved in this browser.");
      });
    },
  },
    el("div", { className: "field" }, el("label", { htmlFor: "key" }, state.key_found ? "Replace the saved key" : "Paste your key"), key,
      el("p", { className: "small soft" }, "It stays in this browser and is sent only to Claude. Save it empty to remove it.")),
    el("button", {}, "Save key"), statusLine());
  return el("section", {}, el("h2", {}, "Claude API key"), form);
}

function onboarding() {
  main.replaceChildren(el("div", { className: "narrow" },
    heading("Before you start", "The tutor uses this to choose topics. It works out your level by itself as you practise."),
    browserTutor && !state.key_found && keyForm(),
    profileForm("Start learning", route)));
}

function home() {
  const topic = el("input", { type: "text", id: "topic", maxLength: 200, placeholder: "Leave empty to let the tutor choose" });
  const scope = el("div", {},
    el("div", { className: "field narrow" },
      el("label", { htmlFor: "topic" }, "Topic for a conversation or reading (optional)"), topic),
    statusLine(),
    el("div", { className: "modes" }, Object.entries(MODES).map(([mode, [name, text]]) =>
      el("button", {
        type: "button",
        onclick: () => run(scope, mode === "reading" ? "Writing your text. This can take half a minute…" : "Starting…", async () => {
          const session = await api("/sessions", "POST", { mode, topic: topic.value });
          speakOnOpen = session.id;
          location.hash = `#/session/${session.id}`;
        }),
      }, el("strong", {}, name), el("span", {}, text)))));
  main.replaceChildren(
    heading("What would you like to practise?"), scope,
    el("h2", {}, "Your skills"),
    el("div", { className: "skills" }, state.skills.map((s) => el("div", { className: "skill" },
      el("div", { className: "row" }, el("strong", {}, s.skill[0].toUpperCase() + s.skill.slice(1)),
        el("span", {}, `${s.band}, ${Math.round(s.score)} of 100${s.pinned ? " (pinned)" : ""}`)),
      el("div", { className: "meter" }, el("i", { style: `width:${s.score}%` }))))));
}

const fix = (c) => el("div", { className: "fix" },
  el("div", { lang: "pt-BR" }, el("del", {}, c.original), " → ", el("ins", {}, c.corrected)),
  el("p", { className: "small" }, c.reason_en), listen(...fixSpeech(c)));

function sidePanel(s) {
  const reading = s.mode === "reading";
  const fixes = reading ? s.data.corrections || [] : s.turns.flatMap((t) => t.reply.corrections).reverse();
  const words = reading ? s.data.passage.new_vocab : s.turns.flatMap((t) => t.reply.new_vocab).reverse();
  const held = !s.ended && s.turns.some((t) => t.reply.deferred);
  return el("aside", { "aria-label": "Corrections and new words" },
    s.mode !== "explain" && [
      el("h2", {}, "Corrections"),
      fixes.length ? fixes.map(fix)
        : el("p", { className: "soft" }, held ? "Saved for the end of the session." : "None so far."),
      el("p"),
    ],
    el("h2", {}, "New words"),
    words.length ? el("ul", { className: "words" }, words.map((w) => el("li", {},
      el("strong", { lang: "pt-BR" }, w.pt), ` ${w.en}`,
      el("div", { className: "small soft", lang: "pt-BR" }, w.example_pt), listen([w.pt, "pt"], [w.example_pt, "pt"]))))
      : el("p", { className: "soft" }, "None so far."));
}

function tutorMessage(t, mode) {
  const r = t.reply;
  const wide = mode !== "conversation";
  const pt = r.reply_pt && el("div", { lang: "pt-BR" }, r.reply_pt);
  const en = r.reply_en && el("div", { className: "en" }, r.reply_en);
  return el("div", { className: "msg tutor" + (wide ? " wide" : "") },
    r.corrected_text && [el("b", {}, "Corrected text"), el("div", { lang: "pt-BR" }, r.corrected_text), el("br")],
    mode === "explain" ? [en, en && pt && el("br"), pt] : [pt, en],
    listen(...messageSpeech(t, mode)));
}

function chat(s) {
  const last = s.turns.at(-1);
  const input = el("textarea", {
    id: "message", rows: s.mode === "writing" ? 8 : 3, maxLength: 6000, lang: s.mode === "explain" ? "en" : "pt-BR",
    onkeydown: (e) => {
      if (s.mode !== "writing" && e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        composer.requestSubmit();
      }
    },
  });
  const act = (busy, path, body) => run(composer, busy, async () => showNew(await api(`/sessions/${s.id}${path}`, "POST", body), path));
  const composer = el("form", {
    className: "composer",
    onsubmit: (e) => {
      e.preventDefault();
      if (input.value.trim()) act("The tutor is replying…", "/turns", { text: input.value });
    },
  },
    el("label", { htmlFor: "message" }, { conversation: "Your reply", explain: "Your question", writing: "Your text" }[s.mode]),
    input,
    el("div", { className: "row" },
      el("button", {}, s.mode === "writing" ? "Correct my text" : "Send"),
      s.mode === "conversation" && last && !last.reply.reply_en &&
        el("button", { type: "button", className: "quiet", onclick: () => act("Translating…", "/english") }, "Say it in English"),
      el("button", { type: "button", className: "quiet", onclick: () => act("Finishing…", "/end") }, "End session")),
    statusLine());
  return [
    el("div", { className: "log" },
      !s.turns.length && el("p", { className: "soft" }, s.mode === "writing"
        ? "Write a few sentences in Portuguese about anything: your day, a plan, something you like."
        : "Ask anything, such as when to use “por” and when to use “para”."),
      s.turns.flatMap((t) => [
        t.learner_text && el("div", { className: "msg me", lang: "pt-BR" }, t.learner_text, listen([t.learner_text])), tutorMessage(t, s.mode)])),
    s.data.recap && el("section", {}, el("h2", {}, "Session recap"), el("p", { className: "passage", lang: "pt-BR" }, s.data.recap), listen([s.data.recap])),
    s.ended ? el("p", { className: "soft" }, "This session has ended.") : composer,
  ];
}

function reading(s) {
  const { passage, translation, answers, grades } = s.data;
  const send = (busy, path, body, keep) => run(form, busy, async () => showNew(await api(`/sessions/${s.id}${path}`, "POST", body), path, keep));
  const values = () => [...form.querySelectorAll("textarea")].map((t) => t.value);
  const form = el("form", {
    onsubmit: (e) => {
      e.preventDefault();
      if (values().some((v) => !v.trim()) && !confirm("Some answers are empty and will count as wrong. Check them anyway?")) return;
      send("Checking your answers…", "/answers", { answers: values() });
    },
  },
    el("h2", {}, "Questions"),
    passage.questions.map((q, i) => el("div", { className: "field" },
      el("label", { htmlFor: `answer${i}` }, `${i + 1}. ${q.question}`), listen([q.question]),
      grades ? [
        el("div", {}, answers[i] || "No answer"),
        el("p", { className: "grade" }, grades[i].result >= 0.99 ? "Correct" : grades[i].result > 0 ? "Partly right" : "Not right"),
        el("p", {}, grades[i].feedback), grades[i].feedback && listen([grades[i].feedback]),
        grades[i].result < 0.99 && el("p", { className: "soft" }, `Expected: ${q.expected_answer}`),
      ] : el("textarea", { id: `answer${i}`, rows: 2, maxLength: 1000 }))),
    !grades && !s.ended && el("div", { className: "row" }, el("button", {}, "Check my answers"),
      !translation && el("button", { type: "button", className: "quiet", onclick: () => send("Translating…", "/english", undefined, values()) }, "Say it in English")),
    !grades && el("p", { className: "soft small" }, "You can answer in English or Portuguese."),
    statusLine());
  return [
    el("p", { className: "passage", lang: "pt-BR" }, passage.text_pt), listen([passage.title, "pt"], [passage.text_pt, "pt"]),
    translation && el("p", { className: "translation" }, translation, listen([translation])),
    form,
  ];
}

function showSession(s, answers) {
  // The learner may have moved to another page while waiting.
  if (location.hash !== `#/session/${s.id}`) return;
  if (s.notice) toast(s.notice);
  const title = s.mode === "reading" ? el("h1", { lang: "pt-BR" }, s.data.passage.title) : el("h1", {}, MODES[s.mode][0]);
  main.replaceChildren(el("div", { className: "session" },
    el("div", { className: "top" }, title, s.ended && el("a", { href: "#/" }, "Practise something else")),
    el("div", {}, s.mode === "reading" ? reading(s) : chat(s)),
    sidePanel(s)));
  answers?.forEach((text, i) => (document.getElementById(`answer${i}`).value = text));
  const input = document.getElementById("message");
  if (input) {
    input.focus({ preventScroll: true });
    if (s.turns.length) input.closest("form").scrollIntoView({ block: "end" });
  }
}

async function history() {
  const rows = await api("/sessions");
  main.replaceChildren(heading("History"), rows.length ? table(["Started", "Practice", "Status"], rows.map((r) => [
    date(r.started_at),
    el("a", { href: `#/session/${r.id}` }, r.title || `${MODES[r.mode][0]}, ${r.messages} message${r.messages === 1 ? "" : "s"}`),
    r.ended_at ? "Finished" : "Open",
  ])) : el("p", {}, "Your sessions will be listed here."));
}

async function errors() {
  const rows = await api("/errors");
  main.replaceChildren(heading("Error log", "Every correction so far. The tutor brings these back in new material."),
    rows.length ? table(["Correction", "Type", "Why", "Seen", "Last seen"], rows.map((r) => [
      el("div", { className: "fix", style: "border:0;padding:0", lang: "pt-BR" }, el("del", {}, r.original), " → ", el("ins", {}, r.correction), listen([r.correction, "pt"])),
      r.type, r.reason, `${r.times_seen}×`, date(r.last_seen),
    ]), [3]) : el("p", {}, "No corrections yet."));
}

async function usage() {
  const rows = await api("/usage");
  const cap = (label, spent, limit) => el("div", {}, el("div", {}, label), el("b", {}, `$${spent.toFixed(3)}`),
    el("div", { className: "soft" }, `of the $${limit.toFixed(2)} cap`),
    el("div", { className: "meter" }, el("i", { style: `width:${limit ? Math.min(100, (spent / limit) * 100) : 100}%` })));
  const days = new Map();
  for (const r of rows) days.set(r.date, [...(days.get(r.date) || []), r]);
  main.replaceChildren(heading("Usage", "What the Claude API has cost. A request is refused if it could go past a cap."),
    el("div", { className: "caps" }, cap("Today", state.spend.today, state.caps.daily_usd), cap("This month", state.spend.month, state.caps.monthly_usd)),
    rows.length ? table(["Day", "Model", "Calls", "Tokens in", "From cache", "Tokens out", "Cost"],
      [...days].flatMap(([day, list]) => [
        [el("strong", {}, day), el("strong", {}, "Total"), "", "", "", "", el("strong", {}, `$${list.reduce((a, r) => a + r.cost, 0).toFixed(4)}`)],
        ...list.map((r) => ["", r.model, r.calls, r.tokens_in.toLocaleString(), r.cache_read.toLocaleString(), r.tokens_out.toLocaleString(), `$${r.cost.toFixed(4)}`]),
      ]), [2, 3, 4, 5, 6]) : el("p", {}, "No calls yet."));
}

function settings() {
  main.replaceChildren(el("div", { className: "narrow" }, heading("Settings"),
    browserTutor && keyForm(),
    el("section", {}, el("h2", {}, "About you"), profileForm("Save", () => toast("Saved. New sessions will use it."))),
    el("section", {}, el("h2", {}, "Skill scores"),
      el("p", { className: "soft" }, "Scores move by themselves, so you can leave these alone. A pinned score stays where you put it."),
      state.skills.map((s) => {
        const score = el("input", { type: "number", id: `score-${s.skill}`, min: 0, max: 100, step: 1, required: true, value: Math.round(s.score) });
        const pinned = el("input", { type: "checkbox", checked: s.pinned });
        const form = el("form", {
          onsubmit: (e) => {
            e.preventDefault();
            run(form, "Saving…", async () => {
              const saved = await api(`/skills/${s.skill}`, "PUT", { score: Number(score.value), pinned: pinned.checked });
              toast(`${s.skill[0].toUpperCase() + s.skill.slice(1)} is now ${saved.band}, ${Math.round(saved.score)} of 100.`);
            });
          },
        }, el("div", { className: "override" },
          el("label", { htmlFor: score.id }, s.skill[0].toUpperCase() + s.skill.slice(1)), score,
          el("label", { className: "check" }, pinned, " Pinned"), el("button", { className: "quiet" }, "Set")), statusLine());
        return form;
      }))));
}

/* ---- routing ---- */

async function route() {
  const hash = location.hash || "#/";
  hush();
  for (const link of document.querySelectorAll("nav a")) {
    if (link.getAttribute("href") === hash) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  try {
    await refresh();
    if (!state.learner) return onboarding();
    const session = hash.match(/^#\/session\/(\d+)$/);
    if (session) {
      const s = await api(`/sessions/${session[1]}`);
      const isNew = speakOnOpen === s.id;
      speakOnOpen = null;
      return isNew ? showNew(s, "") : showSession(s);
    }
    window.scrollTo(0, 0);
    await ({ "#/history": history, "#/errors": errors, "#/usage": usage, "#/settings": settings }[hash] || home)();
  } catch (error) {
    main.replaceChildren(el("p", { className: "error" }, error.message));
  }
}

window.addEventListener("hashchange", route);
route();
