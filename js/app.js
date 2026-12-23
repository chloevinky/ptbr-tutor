// The pages, and which address shows which.
import { ankiFile, due, nextInterval, removeCard, review } from "./cards.js";
import { hasKey, setKey, spend } from "./claude.js";
import { AZURE_FREE, BANDS, SKILLS } from "./config.js";
import { GRAMMAR, PAIRS, PHRASES, SOUNDS, WRITING } from "./content.js";
import { level } from "./levels.js";
import { azureRegion, azureUse, azureVoices, browserVoices, canListen, canScore, hasAzure, hush, passageVoice, pickVoice, playUrl, setAzure, voiceName, watchSpeech } from "./speech.js";
import { backup, bandFor, db, erase, open, reload, restore, save, streak, today } from "./store.js";
import * as tutor from "./tutor.js";
import { box, button, capital, cardPicker, date, el, field, fix, icon, link, listen, meter, mic, plural, pt, read, run, setting, soft, speedPicker, statusLine, stopMic, table, toast, words } from "./ui.js";

const main = document.getElementById("main");
const MODES = {
  conversation: ["Conversation", "speak", "talk"], repeat: ["Listen and repeat", "speak", "repeat"], sound: ["Sounds", "speak", "mouth"],
  dictation: ["Dictation", "listen", "ear"], story: ["Story", "listen", "story"], pairs: ["Which word?", "listen", "pairs"],
  reading: ["Reading", "read", "read"], writing: ["Writing", "write", "write"], explain: ["Ask", "ask", "ask"], quiz: ["Lesson", "", "lesson"],
};
const TABS = { speak: "Speak", listen: "Listen", read: "Read", write: "Write", ask: "Ask", cards: "Flashcards", progress: "Progress", settings: "Settings" };

let speakNext = false; // the page about to open should read its new text aloud

function show(crumbs, ...children) {
  const trail = [["#/", "Home"], ...crumbs];
  document.getElementById("crumbs").replaceChildren(...trail.flatMap(([href, name], i) => [i && " » ", href && i < trail.length - 1 ? link(href, name) : el("b", {}, name)]).filter(Boolean));
  document.title = crumbs.length ? `${crumbs.at(-1)[1]} - PT-BR Tutor` : "PT-BR Tutor";
  main.replaceChildren(...children.flat(Infinity).filter(Boolean));
}

function go(id) {
  speakNext = true;
  location.hash = `#/session/${id}`;
}

// Redraws a session after a change, unless the learner has moved to another page.
function update(id, notice, speak = true) {
  toast(notice);
  if (location.hash !== `#/session/${id}`) return;
  speakNext = speak;
  route();
}

const autoplay = (...items) => {
  if (speakNext && db().settings.autoplay) read(items);
  speakNext = false;
};

/* ---- home ---- */

const levels = () => SKILLS.map((skill) => {
  const l = level(skill);
  return el("div", { className: "level" }, el("div", {}, el("b", {}, capital(skill)), el("span", {}, l.band)), meter(l.score / 100, `${capital(skill)}: ${Math.round(l.score)} of 100`));
});

function lessonBox() {
  const lesson = tutor.todaysLesson(), scope = el("div", { className: "lesson" });
  if (!lesson) {
    scope.append(icon("lesson", 64), el("div", {},
      el("p", {}, "A lesson of 20 to 30 minutes made for you: a warm-up, one grammar point, something to hear and something to say."),
      button("Prepare today's lesson", () => run(scope, "Writing your lesson. This can take a minute…", async () => {
        await tutor.prepareLesson();
        if (["", "#/"].includes(location.hash)) route();
      }), "green big"), statusLine()));
    return box("Today's lesson", scope);
  }
  const { plan, done, grammar } = lesson, finished = tutor.STEPS.every((s) => done[s]);
  const steps = {
    review: ["Warm-up", "Old mistakes and words in new sentences"], grammar: [grammar.name, "Today's grammar point"],
    listening: ["Listen to a story", plan.listening_topic], speaking: ["Say it out loud", `${plural(plan.speaking.length, "phrase")} to repeat`],
  };
  scope.className = "";
  scope.append(el("p", {}, finished ? "Finished! Come back tomorrow for the next one." : plan.intro_en),
    el("ol", { className: "steps" }, tutor.STEPS.map((step) => el("li", { className: done[step] ? "done" : "" },
      el("div", {}, el("b", {}, steps[step][0]), el("div", { className: "small" }, steps[step][1])),
      (step !== "review" || plan.review.length > 0) && button(done[step] ? "Look again" : "Start", () =>
        run(scope, "Getting it ready…", async () => go(await tutor.openStep(step))), done[step] ? "grey" : "green")))), statusLine());
  return box(finished ? "Today's lesson is done" : "Today's lesson", scope);
}

const TILES = [
  ["talk", "Conversation", "Act out a real scene", "#/speak/conversation"], ["repeat", "Listen and repeat", "Say phrases out loud", "#/speak/repeat"],
  ["mouth", "Sounds", "Ão, lh, nh and friends", "#/speak/sounds"], ["story", "Story", "Listen, then answer", "#/listen/story"],
  ["ear", "Dictation", "Type what you hear", "#/listen/dictation"], ["pairs", "Which word?", "Avô or avó?", "#/listen/pairs"],
  ["read", "Reading", "A short text for you", "#/read"], ["write", "Writing", "Get your text corrected", "#/write"], ["ask", "Ask", "Any question at all", "#/ask"],
];

function home() {
  const { learner, errors, notes } = db(), days = streak(), cards = due().length, phrase = PHRASES[(new Date().getDate() - 1) % PHRASES.length];
  const mistakes = [...errors].sort((a, b) => b.last_seen.localeCompare(a.last_seen)).slice(0, 4);
  show([], el("div", { className: "home" },
    el("div", {},
      el("section", { className: "box profile" }, el("div", { className: "in" },
        el("div", { className: "portrait" }, icon("tucano", 120), days > 0 && el("div", { className: "burst" }, el("b", {}, days), days === 1 ? "day" : "days")),
        el("h1", {}, learner.name ? `Oi, ${learner.name}!` : "Oi!"), levels(), el("p", { className: "small" }, link("#/progress", "See your progress")))),
      box("Flashcards", el("p", {}, cards ? `${plural(cards, "card")} to review.` : "Nothing to review right now."), link("#/cards", cards ? "Review them now" : "Open flashcards"))),
    el("div", {}, lessonBox(),
      box("Practise something", el("div", { className: "tiles" }, TILES.map(([name, title, text, href]) =>
        el("a", { href, className: "tile" }, icon(name, 52), el("b", {}, title), el("span", {}, text)))))),
    el("div", {},
      box("Phrase of the day", pt(phrase[0], "p", "phrase"), el("p", {}, phrase[1]), listen([phrase[0], "pt"])),
      notes.length > 0 && box("From your tutor", el("p", {}, notes.at(-1).text), listen([notes.at(-1).text])),
      box("Watch out for", mistakes.length ? [mistakes.map((e) => el("div", { className: "fix", lang: "pt-BR" }, el("del", {}, e.original), " ", el("ins", {}, e.correction))), link("#/mistakes", "All your mistakes")]
        : soft("Your most recent mistakes will be listed here.")))));
}

/* ---- choosing what to practise ---- */

const topicField = () => el("input", { type: "text", id: "topic", maxLength: 200, placeholder: "Leave empty and I'll choose" });

function starter(crumbs, name, title, text, busy, start, { label = "Start", extra, topic = true, note } = {}) {
  const input = topicField();
  const form = el("form", {
    onsubmit: (e) => {
      e.preventDefault();
      const here = location.hash;
      run(form, busy, async () => {
        const id = await start(input.value.trim());
        if (location.hash === here) go(id);
      });
    },
  }, topic && field("Topic", input), extra, el("button", { className: "green big" }, label), statusLine());
  show(crumbs, el("div", { className: "two" }, el("div", {}, box(title, el("div", { className: "lead" }, icon(name, 72), el("p", {}, text)), form)),
    el("div", {}, recentBox(name), note)));
}

function recentBox(name) {
  const mine = db().sessions.filter((s) => MODES[s.mode][2] === name).slice(-6).reverse();
  return box("Recently", mine.length ? el("ul", { className: "links" }, mine.map((s) => el("li", {}, link(`#/session/${s.id}`, titleOf(s)), el("div", { className: "small soft" }, date(s.started_at)))))
    : soft("Nothing yet."));
}

const titleOf = (s) => {
  if (s.data.title) return s.data.title;
  const first = tutor.turnsOf(s.id).find((t) => t.learner_text !== null)?.learner_text;
  return first ? (first.length > 60 ? `${first.slice(0, 57)}…` : first) : MODES[s.mode][0];
};

const choices = (section, list) => show([["", TABS[section]]], box(`What would you like to ${section === "speak" ? "say" : "hear"}?`, el("div", { className: "tiles wide" },
  list.map(([name, title, text, href]) => el("a", { href, className: "tile" }, icon(name, 72), el("b", {}, title), el("span", {}, text))))));

const pages = {
  "": home,
  speak: () => choices("speak", [
    ["repeat", "Listen and repeat", "Hear a phrase, say it back, and see which words came across. The best place to start.", "#/speak/repeat"],
    ["talk", "Conversation", "Act out an everyday scene out loud or by typing. Your tutor plays the other person.", "#/speak/conversation"],
    ["mouth", "Sounds", "Practise the sounds that English speakers find hard.", "#/speak/sounds"],
  ]),
  "speak/repeat": () => starter([["#/speak", "Speak"], ["", "Listen and repeat"]], "repeat", "Listen and repeat", "You hear ten phrases. Say each one back, and the words that came across turn green.",
    "Choosing your phrases…", tutor.startRepeat),
  "speak/conversation": () => {
    const typed = el("input", { type: "radio", name: "how", id: "typed" }), spoken = el("input", { type: "radio", name: "how", id: "spoken", checked: canListen() });
    typed.checked = !spoken.checked;
    starter([["#/speak", "Speak"], ["", "Conversation"]], "talk", "Conversation", "Your tutor sets a scene and plays the other person. Mistakes are corrected beside the chat as you go.",
      "Setting the scene…", (topic) => tutor.startConversation(topic, spoken.checked), {
        extra: el("div", { className: "radios" }, el("label", { htmlFor: "spoken" }, spoken, " Mostly out loud"), el("label", { htmlFor: "typed" }, typed, " Mostly typing")),
      });
  },
  "speak/sounds": () => show([["#/speak", "Speak"], ["", "Sounds"]],
    !canScore() && el("p", { className: "note" }, "You can practise now, but real pronunciation scores need Azure Speech. ", link("#/settings", "Connect it in Settings"), "."),
    box("Pick a sound", el("div", { className: "sounds" }, SOUNDS.map((s) => {
      const mine = db().sounds[s.id];
      return el("button", { type: "button", className: "sound", onclick: async () => go(await tutor.startSound(s.id)) },
        el("b", { lang: "pt-BR" }, s.name), el("span", { lang: "pt-BR" }, s.like), mine ? meter(mine.average / 100, `Average ${Math.round(mine.average)} of 100`) : el("small", {}, "Not tried yet"));
    })))),
  listen: () => choices("listen", [
    ["story", "Story", "Hear a short story or message, then answer questions about it.", "#/listen/story"],
    ["ear", "Dictation", "Hear one sentence at a time and type what you heard.", "#/listen/dictation"],
    ["pairs", "Which word?", "Two words that differ by one sound. Which one did you hear?", "#/listen/pairs"],
  ]),
  "listen/story": () => starter([["#/listen", "Listen"], ["", "Story"]], "story", "Story", "Listen as often as you like, answer the questions, then see the text.",
    "Writing something for you to hear…", (topic) => tutor.startListen("story", topic)),
  "listen/dictation": () => starter([["#/listen", "Listen"], ["", "Dictation"]], "ear", "Dictation", "You hear one sentence at a time. Type it, and see exactly which words you missed.",
    "Writing something for you to hear…", (topic) => tutor.startListen("dictation", topic)),
  "listen/pairs": () => starter([["#/listen", "Listen"], ["", "Which word?"]], "pairs", "Which word?", "Ten rounds. You hear one word and choose between two that sound almost the same. The ones you miss come back next time.",
    "Shuffling…", tutor.startPairs, { topic: false }),
  read: () => {
    const web = el("input", { type: "checkbox", id: "web" });
    starter([["", "Read"]], "read", "Reading", "A short text written at your level, with questions. Answer in English or Portuguese.", "Writing your text. This can take half a minute…",
      (topic) => tutor.startReading(topic, web.checked), { extra: el("p", {}, el("label", { className: "check", htmlFor: "web" }, web, " Base it on something real from a Brazilian website (costs a few cents more)")) });
  },
  write: () => composerPage("write", "writing", "Writing", "Write a few sentences in Portuguese. You get the whole text back corrected, with reasons.", "Your text", "Correct my text", 9),
  ask: () => composerPage("ask", "explain", "Ask", "Ask about grammar, words or life in Brazil. The answer comes in English with examples.", "Your question", "Ask", 3),
  cards, progress, mistakes, history, costs, settings,
};

function composerPage(section, mode, title, text, label, action, rows) {
  const input = el("textarea", { id: "message", rows, maxLength: 6000, lang: mode === "writing" ? "pt-BR" : "en" });
  const topic = new URLSearchParams(location.hash.split("?")[1]).get("about");
  if (topic) input.value = `Can you explain this: ${topic}?`;
  const form = el("form", {
    onsubmit: (e) => {
      e.preventDefault();
      if (!input.value.trim()) return;
      run(form, mode === "writing" ? "Reading your text…" : "Thinking…", async () => {
        const here = location.hash, id = await tutor.startPlain(mode);
        toast(await tutor.sendTurn(id, input.value.trim()));
        if (location.hash === here) go(id);
      });
    },
  }, field(label, input), el("button", { className: "green big" }, action), statusLine());
  const ideas = WRITING[level("writing").beginner ? 0 : 1], start = new Date().getDate() % ideas.length;
  show([["", TABS[section]]], el("div", { className: "two" }, el("div", {}, box(title, el("div", { className: "lead" }, icon(MODES[mode][2], 72), el("p", {}, text)), form)),
    el("div", {}, mode === "writing" && box("Stuck for ideas?", el("ul", {}, [0, 1, 2].map((i) => el("li", {}, ideas[(start + i) % ideas.length])))), recentBox(MODES[mode][2]))));
}

/* ---- a session ---- */

const finishedBox = (s, ...children) => box("Well done!", children, el("div", { className: "row" },
  s.data.lesson_id ? el("a", { className: "button green", href: "#/" }, "Back to today's lesson") : el("a", { className: "button green", href: againLink(s) }, "Do another"),
  el("a", { className: "button grey", href: "#/" }, "Home")));
const againLink = (s) => ({
  conversation: "#/speak/conversation", repeat: "#/speak/repeat", sound: "#/speak/sounds", dictation: "#/listen/dictation", story: "#/listen/story", pairs: "#/listen/pairs",
  reading: "#/read", writing: "#/write", explain: "#/ask", quiz: "#/",
}[s.mode]);
const picker = (s) => s.ended_at && cardPicker(s.id, () => update(s.id, "", false));

function sessionPage(id) {
  const s = tutor.session(id), [name, section] = MODES[s.mode];
  const views = { conversation: chat, explain: chat, writing: chat, reading, dictation, story, pairs, repeat, sound: repeat, quiz };
  show([...(section ? [[`#/${section}`, TABS[section]]] : []), ["", s.data.title || name]], el("div", { className: "two" }, views[s.mode](s)));
}

const speechOf = (t) => {
  const r = t.reply;
  return [[r.corrected_text, "pt"], ...(r.examples ? [[r.reply_en], ...r.examples.map((e) => [e.pt, "pt"])] : [[r.reply_pt, "pt"], [r.reply_en]])];
};

function bubble(t, mode, hidden) {
  const r = t.reply, body = [
    r.corrected_text && [el("b", {}, "Corrected text"), pt(r.corrected_text, "p", "big-pt")],
    r.reply_pt && pt(r.reply_pt, "p", mode === "conversation" ? "big-pt" : ""),
    r.reply_en && el("p", { className: mode === "conversation" ? "soft" : "" }, r.reply_en),
    r.examples?.length > 0 && el("ul", { className: "examples" }, r.examples.map((e) => el("li", {}, listen([e.pt, "pt"]), pt(e.pt, "b"), el("div", { className: "small" }, e.en)))),
  ];
  const node = el("div", { className: "msg tutor" }, listen(...speechOf(t)),
    hidden ? button("Show the text", (e) => e.target.replaceWith(...el("div", {}, body).childNodes), "grey small-button") : body);
  return node;
}

function chat(s) {
  const { id, mode } = s, turns = tutor.turnsOf(id), last = turns.at(-1), talking = mode === "conversation", ended = Boolean(s.ended_at);
  const hide = talking && !ended && db().settings.hide_text;
  const input = el("textarea", {
    id: "message", rows: mode === "writing" ? 7 : 2, maxLength: 6000, lang: mode === "explain" ? "en" : "pt-BR", oninput: () => (spoken = false),
    onkeydown: (e) => {
      if (mode !== "writing" && e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        form.requestSubmit();
      }
    },
  });
  let spoken = false;
  const act = (busy, action, speak) => run(form, busy, async () => update(id, await action(), speak));
  const help = (kind, options) => {
    tutor.addHelp(id, kind);
    read([[last.reply.reply_pt, "pt"]], options);
  };
  const form = el("form", {
    className: "composer",
    onsubmit: (e) => {
      e.preventDefault();
      if (input.value.trim()) act("Your tutor is thinking…", () => tutor.sendTurn(id, input.value.trim(), spoken));
    },
  },
    talking && last && el("div", { className: "row" },
      button("Repeat", () => help("repeat"), "grey"), button("Slower", () => help("slower", { slower: true }), "grey"),
      !last.reply.reply_en && button("Say it in English", () => act("Translating…", () => tutor.translateLast(id), false), "grey"),
      last.reply.ideas?.length > 0 && button("Give me ideas", (e) => {
        tutor.addHelp(id, "ideas");
        e.target.closest(".row").after(el("ul", { className: "ideas" }, last.reply.ideas.map((idea) => el("li", {}, listen([idea.pt, "pt"]), pt(idea.pt, "b"), ` ${idea.en}`))));
        e.target.remove();
      }, "grey")),
    talking && mic(({ text }) => {
      input.value = text;
      spoken = true;
      form.querySelector(".heard").hidden = false;
    }),
    talking && el("p", { className: "heard", hidden: true }, "This is what I heard. Send it, or hold the button to say it again."),
    el("label", { htmlFor: "message" }, { conversation: "Or type it", explain: "Ask something else", writing: "Send another text" }[mode]), input,
    el("div", { className: "row" }, el("button", { className: "green" }, mode === "writing" ? "Correct my text" : "Send"),
      button("Finish", () => act("Finishing…", () => tutor.endSession(id), false), "grey"),
      talking && el("label", { className: "check" }, el("input", {
        type: "checkbox", checked: db().settings.hide_text, onchange: async (e) => {
          await setting("hide_text", e.target.checked);
          update(id, "", false);
        },
      }), " Hide the tutor's text")),
    statusLine());
  const fixes = turns.filter((t) => ended || !t.reply.held).flatMap((t) => t.reply.corrections || []).reverse(), fresh = [...new Map(turns.flatMap((t) => t.reply.new_vocab).map((w) => [w.pt, w])).values()].reverse();
  if (last) autoplay(...speechOf(last), ...(last.reply.held ? [] : (last.reply.corrections || []).flatMap((c) => [[c.corrected, "pt"], [c.reason_en]])));
  if (turns.length > 1) requestAnimationFrame(() => (ended ? document.querySelector(".log") : form).scrollIntoView({ block: "end" }));
  return [
    el("div", {}, box(MODES[mode][0], el("div", { className: "log" }, turns.map((t) => [
      t.learner_text !== null && el("div", { className: "msg me", lang: mode === "explain" ? "en" : "pt-BR" }, listen([t.learner_text]), t.learner_text), bubble(t, mode, hide && t === last)])), !ended && form),
    s.data.recap && box("Recap", pt(s.data.recap, "p"), listen([s.data.recap])), ended && finishedBox(s, el("p", {}, "This session is finished."))),
    el("div", {}, picker(s), mode !== "explain" && box("Corrections", fixes.length ? fixes.map(fix) : soft(!ended && turns.some((t) => t.reply.held) ? "Saved for the end." : "None so far.")),
      box("New words", fresh.length ? words(fresh) : soft("None so far."))),
  ];
}

function reading(s) {
  const { id } = s, { passage, translation, answers, grades, corrections } = s.data;
  const boxes = passage.questions.map((q, i) => el("textarea", { id: `answer${i}`, rows: 2, maxLength: 1000 }));
  const form = el("form", {
    onsubmit: (e) => {
      e.preventDefault();
      const given = boxes.map((b) => b.value.trim());
      if (given.some((a) => !a) && !confirm("Some answers are empty and will count as wrong. Check them anyway?")) return;
      run(form, "Checking your answers…", async () => update(id, await tutor.gradeReading(id, given), false));
    },
  }, passage.questions.map((q, i) => el("div", { className: "field" }, el("label", { htmlFor: `answer${i}` }, `${i + 1}. ${q.question}`),
    grades ? [el("p", {}, answers[i] || "No answer"), el("p", { className: grades[i].result >= 0.99 ? "right" : "wrong" }, grades[i].result >= 0.99 ? "Correct" : grades[i].result > 0 ? "Partly right" : "Not right"),
      el("p", {}, grades[i].feedback), grades[i].result < 0.99 && soft(`Expected: ${q.expected_answer}`)] : boxes[i])),
    !grades && el("div", { className: "row" }, el("button", { className: "green" }, "Check my answers"),
      !translation && button("Show me the English", () => run(form, "Translating…", async () => {
        const kept = boxes.map((b) => b.value);
        await tutor.translateReading(id);
        update(id, "", false);
        kept.forEach((text, i) => { const place = document.getElementById(`answer${i}`); if (place) place.value = text; });
      }), "grey")), statusLine());
  autoplay([passage.title, "pt"], [passage.text_pt, "pt"]);
  return [
    el("div", {}, box("", pt(passage.title, "h1"), listen([passage.title, "pt"], [passage.text_pt, "pt"]), pt(passage.text_pt, "p", "passage"),
      passage.source_url && el("p", { className: "small" }, "Based on ", el("a", { href: passage.source_url, target: "_blank", rel: "noopener noreferrer" }, passage.source_title || passage.source_url)),
      translation && el("p", { className: "translation" }, translation)), box("Questions", form), grades && finishedBox(s, el("p", {}, `${grades.filter((g) => g.result >= 0.99).length} of ${grades.length} right.`))),
    el("div", {}, picker(s), corrections?.length > 0 && box("Corrections", corrections.map(fix)), box("New words", passage.new_vocab.length ? words(passage.new_vocab) : soft("None in this text."))),
  ];
}

const passageBox = (s) => box("The text", el("div", { className: "lines" }, s.data.lines.map((l) => el("div", {}, listen([l.pt, "pt"]), pt(l.pt, "b"), el("div", { className: "small soft" }, l.en)))));

function story(s) {
  const { id } = s, { lines, questions, answers } = s.data, voice = passageVoice(id), all = lines.map((l) => [l.pt, "pt"]);
  const hear = (kind, options) => {
    if (kind && !answers) tutor.noteHelp(id, kind);
    read(all, { voice, ...options });
  };
  const form = el("form", {
    onsubmit: (e) => {
      e.preventDefault();
      const given = questions.map((_, i) => Number(new FormData(form).get(`q${i}`) ?? -1));
      if (given.includes(-1)) return toast("Answer every question first. A guess is fine.");
      run(form, "Checking…", async () => update(id, await tutor.markStory(id, given), false));
    },
  }, questions.map((q, i) => el("fieldset", {}, el("legend", {}, `${i + 1}. ${q.question}`), q.options.map((text, n) => el("label", {
    className: answers ? (n === q.answer ? "right" : n === answers[i] ? "wrong" : "") : "",
  }, el("input", { type: "radio", name: `q${i}`, value: n, checked: answers?.[i] === n, disabled: Boolean(answers) }), ` ${text}`)))),
    !answers && el("button", { className: "green" }, "Check my answers"), statusLine());
  if (speakNext && db().settings.autoplay) hear();
  speakNext = false;
  return [
    el("div", {}, box(s.data.title, el("div", { className: "row" }, button("Play it", () => hear("repeat"), "big blue"), button("Slower", () => hear("slower", { slower: true }), "grey"))),
      box("Questions", form), answers && [finishedBox(s, el("p", {}, `${questions.filter((q, i) => q.answer === answers[i]).length} of ${questions.length} right.`)), passageBox(s)]),
    el("div", {}, picker(s), answers ? box("New words", words(s.data.new_vocab)) : box("Tip", el("p", {}, "Listen once without stopping. Then read the questions and listen again."))),
  ];
}

const marks = (list) => el("p", { className: "marks", lang: "pt-BR" }, list.map((w) => el("span", { className: w.state, title: w.given && w.state !== "right" ? `You wrote “${w.given}”` : w.state === "missed" ? "Missed" : "" }, w.word)));

function dictation(s) {
  const { id } = s, { lines, results } = s.data, at = results.length, ended = Boolean(s.ended_at), voice = passageVoice(id), last = results.at(-1);
  const input = el("textarea", { id: "heard", rows: 2, maxLength: 500, lang: "pt-BR", spellcheck: false, onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); form.requestSubmit(); } } });
  const hear = (kind, options) => {
    if (kind) tutor.noteHelp(id, kind);
    read([[lines[at].pt, "pt"]], { voice, ...options });
  };
  const form = !ended && el("form", {
    onsubmit: (e) => {
      e.preventDefault();
      if (input.value.trim()) run(form, "Checking…", async () => update(id, await tutor.markLine(id, input.value)));
    },
  }, el("div", { className: "row" }, button("Play it", () => hear("repeat"), "big blue"), button("Slower", () => hear("slower", { slower: true }), "grey")),
    field("What did you hear?", input), el("button", { className: "green" }, "Check"), statusLine());
  if (!ended && speakNext && db().settings.autoplay) hear();
  speakNext = false;
  if (form) requestAnimationFrame(() => input.focus({ preventScroll: true }));
  const average = results.reduce((sum, r) => sum + r.result, 0) / (at || 1);
  return [
    el("div", {}, last && box(`Sentence ${at}`, marks(last.words), el("p", {}, lines[at - 1].en), listen([lines[at - 1].pt, "pt"]), last.words.some((w) => w.state === "accent") && soft("Yellow words only need their accents checked.")),
      form ? box(`Sentence ${at + 1} of ${lines.length}`, form) : [finishedBox(s, el("p", {}, `You caught ${Math.round(average * 100)}% of the words.`)), passageBox(s)]),
    el("div", {}, picker(s), ended ? box("New words", words(s.data.new_vocab)) : box("Colours", el("p", { className: "marks" }, el("span", { className: "right" }, "right"), el("span", { className: "accent" }, "accents"), el("span", { className: "wrong" }, "different"), el("span", { className: "missed" }, "missed")))),
  ];
}

function pairs(s) {
  const { id } = s, { rounds, results } = s.data, at = results.length, ended = Boolean(s.ended_at);
  const word = (round, n) => PAIRS[round.pair].slice(n * 2, n * 2 + 2);
  const right = results.filter((a, i) => a === rounds[i].play).length;
  const scope = el("div", {});
  if (!ended) {
    const play = () => read([[word(rounds[at], rounds[at].play)[0], "pt"]]);
    scope.append(el("div", { className: "row center" }, button("Play it", play, "big blue")), el("div", { className: "row center" }, [0, 1].map((n) =>
      el("button", { type: "button", className: "choice", onclick: () => run(scope, "", async () => update(id, await tutor.markPair(id, n))) }, pt(word(rounds[at], n)[0], "b"), el("span", {}, word(rounds[at], n)[1])))), statusLine());
    if (speakNext && db().settings.autoplay && !at) play();
  }
  speakNext = false;
  const report = (i) => {
    const round = rounds[i], [said, other] = [word(round, round.play), word(round, 1 - round.play)], ok = results[i] === round.play;
    return el("div", { className: "fix" }, el("b", { className: ok ? "right" : "wrong" }, ok ? "Right " : "Not quite "), " It was ", pt(said[0], "b"), `, ${said[1]}. `, listen([said[0], "pt"]), " The other is ", pt(other[0], "b"), `, ${other[1]}. `, listen([other[0], "pt"]));
  };
  return [
    el("div", {}, at > 0 && !ended && box("Last one", report(at - 1)), ended ? [finishedBox(s, el("p", {}, `${right} of ${rounds.length} right.`)), box("All ten", rounds.map((_, i) => report(i)))] : box(`Round ${at + 1} of ${rounds.length}`, scope)),
    el("div", {}, box("Score", el("p", { className: "score" }, `${right} / ${at}`))),
  ];
}

const spokenWords = (attempt) => el("p", { className: "marks", lang: "pt-BR" }, attempt.words.map((w) =>
  el("span", { className: w.missed ? "missed" : w.score >= 80 ? "right" : w.score >= 60 ? "accent" : "wrong", title: attempt.scored && !w.missed ? `${w.score} of 100` : "" }, w.word)));

function repeat(s) {
  const { id } = s, { phrases, at, results } = s.data, ended = Boolean(s.ended_at), phrase = phrases[at], sound = SOUNDS.find((x) => x.id === s.data.sound);
  if (ended) {
    const tried = results.filter(Boolean), good = tried.filter((r) => r.result >= 0.8).length;
    speakNext = false;
    return [el("div", {}, finishedBox(s, el("p", {}, tried.length ? `${good} of ${phrases.length} came across clearly.` : "You skipped every phrase this time.")),
      box("The phrases", phrases.map((p, i) => el("div", { className: "fix" }, listen([p.pt, "pt"]), results[i] ? spokenWords(results[i]) : pt(p.pt, "p"), el("p", { className: "small" }, p.en))))),
    el("div", {}, sound ? soundTip(sound) : null)];
  }
  const help = [], outcome = el("div", {}), scope = el("div", {});
  const hear = (kind, options) => {
    if (kind) help.push(kind);
    return read([[phrase.pt, "pt"]], options);
  };
  const next = button(at + 1 < phrases.length ? "Next phrase" : "Finish", () => run(scope, "", async () => update(id, await tutor.nextPhrase(id) && "")), results[at] ? "green" : "grey");
  scope.append(pt(phrase.pt, "p", "phrase big"), el("p", { className: "center" }, phrase.en),
    el("div", { className: "row center" }, button("Play it", () => hear("repeat"), "blue"), button("Slower", () => hear("slower", { slower: true }), "grey")),
    mic(async (heard) => {
      const { attempt, notice } = await tutor.markPhrase(id, heard, help);
      toast(notice);
      const verdict = attempt.result >= 0.8 ? "Muito bem!" : attempt.result >= 0.6 ? "Nearly there." : "Try it once more.";
      outcome.replaceChildren(el("p", { className: "center verdict" }, verdict, attempt.scored && ` ${heard.score} of 100`), spokenWords(attempt),
        el("p", { className: "center small" }, "I heard: ", pt(heard.text)),
        heard.audio ? el("div", { className: "row center" }, button("Hear yourself", () => playUrl(heard.audio).catch((e) => toast(e.message)), "grey"), button("Hear both", async () => {
          await hear();
          await playUrl(heard.audio).catch(() => {});
        }, "grey")) : "");
      next.className = "green";
    }, { reference: phrase.pt }), outcome, el("div", { className: "row center" }, next), statusLine());
  if (speakNext && db().settings.autoplay) hear();
  speakNext = false;
  return [el("div", {}, box(`Phrase ${at + 1} of ${phrases.length}`, scope)),
    el("div", {}, sound ? soundTip(sound) : box("How it works", el("p", {}, "Listen first. Then hold the button, say the phrase, and let go. Try as often as you like; the first try counts."))),
  ];
}

const soundTip = (sound) => box("How to say it", el("p", {}, sound.how), listen([sound.how], ...sound.words.slice(0, 3).map(([w]) => [w, "pt"])));

const gapText = (q, answer) => {
  const [before, after = ""] = q.sentence.split(/_{2,}/);
  return el("p", { className: "phrase", lang: "pt-BR" }, before, answer === undefined ? el("span", { className: "gap" }) : el("ins", {}, answer), after);
};

function quiz(s) {
  const { id } = s, { questions, results, explanation, examples } = s.data, at = results.length, ended = Boolean(s.ended_at), q = questions[at], scope = el("div", {});
  const whole = (item) => item.sentence.replace(/_{2,}/, item.options[item.answer]);
  if (!ended) {
    scope.append(gapText(q), el("p", {}, q.sentence_en), el("div", { className: "row" }, q.options.map((text, n) =>
      el("button", { type: "button", className: "choice", lang: "pt-BR", onclick: () => run(scope, "", async () => update(id, await tutor.markGap(id, n))) }, text))), statusLine());
  }
  const report = (i) => {
    const item = questions[i], ok = results[i] === item.answer;
    return el("div", { className: "fix" }, listen([whole(item), "pt"], [item.why_en]), el("b", { className: ok ? "right" : "wrong" }, ok ? "Right" : `Not quite. You chose “${item.options[results[i]]}”.`), gapText(item, item.options[item.answer]), el("p", { className: "small" }, item.why_en));
  };
  if (at && !ended) autoplay([whole(questions[at - 1]), "pt"], [questions[at - 1].why_en]);
  else if (explanation && !at) autoplay([explanation], ...examples.map((e) => [e.pt, "pt"]));
  speakNext = false;
  const cards = due().length;
  return [
    el("div", {}, explanation && box(s.data.title, listen([explanation]), el("p", { className: "explanation" }, explanation),
      el("ul", { className: "examples" }, examples.map((e) => el("li", {}, listen([e.pt, "pt"]), pt(e.pt, "b"), el("div", { className: "small" }, e.en))))),
    at > 0 && !ended && box("Last one", report(at - 1)),
    ended ? [finishedBox(s, el("p", {}, `${results.filter((a, i) => a === questions[i].answer).length} of ${questions.length} right.`), s.data.step === "review" && cards > 0 && el("p", {}, link("#/cards", `You also have ${plural(cards, "flashcard")} to review.`))), box("Your answers", questions.map((_, i) => report(i)))]
      : box(`Question ${at + 1} of ${questions.length}`, scope)),
    el("div", {}, box("Score", el("p", { className: "score" }, `${results.filter((a, i) => a === questions[i].answer).length} / ${at}`))),
  ];
}

/* ---- flashcards ---- */

function cards() {
  const ready = due(), card = ready[0], all = db().cards, scope = el("div", { className: "flash" });
  if (card) {
    const toEnglish = card.kind === "word" && card.reps % 2 === 1; // each word is asked both ways in turn
    const back = el("div", { hidden: true }, pt(card.pt, "p", "phrase big"), card.kind === "word" ? [el("p", {}, card.en), card.example && pt(card.example, "p", "soft")] : el("p", {}, card.en), listen([card.pt, "pt"], [card.example, "pt"]),
      el("div", { className: "row center" }, ["Again", "Hard", "Good", "Easy"].map((label, n) => {
        const days = nextInterval(card, n);
        return el("button", { type: "button", className: ["red", "orange", "green", "blue"][n], onclick: () => run(scope, "", async () => { await review(card.id, n); if (location.hash === "#/cards") cards(); }) },
          label, el("small", {}, days ? plural(days, "day") : "5 minutes"));
      })));
    const flip = button("Show the answer", () => {
      flip.hidden = true;
      back.hidden = false;
      if (db().settings.autoplay) read([[card.pt, "pt"]]);
    }, "big blue");
    scope.append(el("div", { className: "face" }, card.kind === "word" ? (toEnglish ? [pt(card.pt, "p", "phrase big"), listen([card.pt, "pt"])] : [el("p", { className: "phrase big" }, card.en), soft("How do you say it in Portuguese?")])
      : card.front ? [gapText({ sentence: card.front }), soft("What goes in the gap? Before, you put “", pt(card.wrong), "”.")] : [pt(card.wrong, "p", "phrase big"), soft("What is wrong with this?")]), flip, back, statusLine());
  }
  show([["", "Flashcards"]], el("div", { className: "two" },
    el("div", {}, card ? box(`${plural(ready.length, "card")} to review`, scope) : box("Flashcards", el("div", { className: "lead" }, icon("cards", 72), el("p", {}, all.length ? "You're up to date. Cards come back just before you would forget them." : "Words and mistakes from your practice become cards here. Do a conversation, a reading or a story first."))),
      cardPicker(undefined, () => { if (location.hash === "#/cards") cards(); })),
    el("div", {}, box("Your cards", el("p", {}, `${plural(all.length, "card")} in all.`), all.length > 0 && [button("Save for Anki", () => download("ptbr-tutor-anki.txt", ankiFile(), "text/plain"), "grey"),
      soft("In Anki, use File, then Import."), el("details", {}, el("summary", {}, "See them all"), el("ul", { className: "links" }, [...all].reverse().map((c) => el("li", {}, listen([c.pt, "pt"]), pt(c.pt, "b"), " ", button("Delete", async () => {
        if (!confirm(`Delete the card “${c.pt}”?`)) return;
        await removeCard(c.id);
        cards();
      }, "plain")))))]))));
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  el("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/* ---- progress ---- */

const progressTabs = (here) => el("div", { className: "subtabs" }, [["#/progress", "Overview"], ["#/mistakes", "Mistakes"], ["#/history", "History"], ["#/costs", "Costs"]].map(([href, name]) =>
  el("a", { href, ariaCurrent: href === here ? "page" : null }, name)));

function progress() {
  const { days, grammar, sounds, notes } = db(), calendar = [];
  for (let i = 27; i >= 0; i--) {
    const day = new Date();
    day.setDate(day.getDate() - i);
    const count = days[day.toLocaleDateString("sv")];
    calendar.push(el("span", { className: count ? "on" : "", title: `${day.toLocaleDateString([], { dateStyle: "medium" })}: ${count ? plural(count, "exercise") : "nothing"}` }, day.getDate()));
  }
  show([["", "Progress"]], progressTabs("#/progress"), el("div", { className: "two" },
    el("div", {}, box("Your levels", levels(), soft("Levels move by themselves as you practise. They run from Pre-A1 to B2.")),
      box("Grammar", BANDS.map((band) => {
        const points = GRAMMAR.filter((g) => g.band === band);
        return el("details", { open: band === level("writing").band }, el("summary", {}, `${band}: ${points.filter((g) => grammar[g.id]).length} of ${points.length} met`),
          el("ul", { className: "topics" }, points.map((g) => el("li", { className: grammar[g.id] ? "done" : "" },
            link(`#/ask?about=${encodeURIComponent(g.name)}`, g.name), grammar[g.id] && el("small", {}, ` ${Math.round(grammar[g.id].mastery * 100)}%`)))));
      }), soft("Your daily lesson works through these in order. Click one to ask about it."))),
    el("div", {}, box("Last four weeks", el("div", { className: "calendar" }, calendar), el("p", {}, streak() ? `${plural(streak(), "day")} in a row.` : "Do one exercise today to start a streak.")),
      box("Your sounds", SOUNDS.map((s) => el("div", { className: "level" }, el("div", {}, el("b", { lang: "pt-BR" }, s.name), el("span", {}, sounds[s.id] ? `${Math.round(sounds[s.id].average)}` : "not tried")), meter((sounds[s.id]?.average || 0) / 100))), link("#/speak/sounds", "Practise them")),
      notes.length > 0 && box("Notes from your tutor", [...notes].reverse().slice(0, 5).map((n) => el("div", { className: "fix" }, el("b", {}, date(n.created_at)), el("p", {}, n.text)))))));
}

function mistakes() {
  const rows = [...db().errors].sort((a, b) => b.last_seen.localeCompare(a.last_seen));
  show([["#/progress", "Progress"], ["", "Mistakes"]], progressTabs("#/mistakes"), box("Your mistakes", soft("Your tutor brings these back in new material until they stick."),
    rows.length ? table(["Mistake", "Kind", "Why", "Seen"], rows.map((r) => [
      el("div", { lang: "pt-BR" }, el("del", {}, r.original), " ", el("ins", {}, r.correction), " ", listen([r.correction, "pt"])), r.type, r.reason, `${r.times_seen}×`]), [3]) : el("p", {}, "None yet.")));
}

function history() {
  const rows = [...db().sessions].reverse().slice(0, 200);
  show([["#/progress", "Progress"], ["", "History"]], progressTabs("#/history"), box("Everything you've done", rows.length ? table(["When", "What", "Practice", ""], rows.map((s) => [
    date(s.started_at), link(`#/session/${s.id}`, titleOf(s)), MODES[s.mode][0], s.ended_at ? "Finished" : "Open"])) : el("p", {}, "Nothing yet.")));
}

const NAMES = {
  conversation: "Conversations", explain: "Questions", writing: "Writing", recap: "Recaps", summary: "Conversation notes", translate: "Translations", reading: "Reading", reading_web: "Reading from the web",
  reading_grade: "Marking answers", listening: "Listening passages", phrases: "Phrases to repeat", lesson: "Daily lessons", weekly: "Weekly notes",
};

function costs() {
  const { usage, settings } = db(), spent = spend(), azure = azureUse(), days = new Map();
  const gauge = (label, used, limit, text) => el("div", { className: "level" }, el("div", {}, el("b", {}, label), el("span", {}, text)), meter(limit ? used / limit : 1));
  for (const r of usage) {
    const key = `${r.date} ${r.task}`, row = days.get(key) || { date: r.date, task: r.task, calls: 0, cost: 0 };
    row.calls += 1;
    row.cost += r.cost;
    days.set(key, row);
  }
  const rows = [...days.values()].sort((a, b) => b.date.localeCompare(a.date) || b.cost - a.cost).slice(0, 120);
  show([["#/progress", "Progress"], ["", "Costs"]], progressTabs("#/costs"), el("div", { className: "two" },
    el("div", {}, box("Claude", gauge("Today", spent.today, settings.daily, `$${spent.today.toFixed(3)} of $${settings.daily.toFixed(2)}`), gauge("This month", spent.month, settings.monthly, `$${spent.month.toFixed(2)} of $${settings.monthly.toFixed(2)}`),
      soft("Nothing is sent if it could go past a limit. ", link("#/settings", "Change the limits"), "."),
      rows.length > 0 && table(["Day", "What", "Requests", "Cost"], rows.map((r) => [r.date, NAMES[r.task] || r.task, r.calls, `$${r.cost.toFixed(4)}`]), [2, 3]))),
    el("div", {}, box("Azure Speech", hasAzure() ? [gauge("Voice", azure.chars, AZURE_FREE.chars, `${Math.round(azure.chars / 1000)}K of 500K letters`), gauge("Your speech", azure.seconds, AZURE_FREE.seconds, `${Math.round(azure.seconds / 60)} of 300 minutes`),
      soft("The free amounts for this month. When one runs out, the tutor uses your browser's own voice or hearing instead.")] : el("p", {}, "Not connected. ", link("#/settings", "Set it up"), ".")))));
}

/* ---- settings and first visit ---- */

function form(submit, action, ...children) {
  const node = el("form", {
    onsubmit: (e) => {
      e.preventDefault();
      run(node, "Saving…", action);
    },
  }, children, el("button", { className: "green" }, submit), statusLine());
  return node;
}

function profileForm(submit, done) {
  const { name = "", interests = "", goals = "" } = db().learner || {};
  const inputs = {
    name: el("input", { type: "text", id: "name", maxLength: 40, value: name }),
    interests: el("textarea", { id: "interests", rows: 2, maxLength: 1000, value: interests }), goals: el("textarea", { id: "goals", rows: 2, maxLength: 1000, value: goals }),
  };
  return form(submit, async () => {
    await save((d) => (d.learner = { ...d.learner, ...Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()])) }));
    done();
  }, field("Your first name (optional)", inputs.name, "Only shown on this page. It is never sent anywhere."), field("What are you interested in?", inputs.interests), field("What do you want Portuguese for?", inputs.goals));
}

function keyForm(done) {
  const key = el("input", { type: "password", id: "key", autocomplete: "off", spellcheck: false, placeholder: "sk-ant-…" });
  return form("Save key", async () => {
    const removing = !key.value.trim();
    if (removing && !confirm("Remove the saved Claude key from this browser?")) return;
    setKey(key.value);
    toast(removing ? "The key was removed." : "The key is saved in this browser.");
    done();
  }, field(hasKey() ? "Replace the saved key" : "Paste your key", key, "It stays in this browser and is sent only to Claude. Save it empty to remove it."));
}

function azureForm() {
  const key = el("input", { type: "password", id: "azure-key", autocomplete: "off", spellcheck: false }), region = el("input", { type: "text", id: "azure-region", value: azureRegion(), placeholder: "brazilsouth", spellcheck: false });
  return el("div", {}, el("p", {}, hasAzure() ? "Connected. Your tutor uses Azure's voices and scores your pronunciation." : "Optional, and free for this much use. It adds more Brazilian voices and real pronunciation scores, and works in every browser."),
    el("details", { open: !hasAzure() }, el("summary", {}, "How to get a key"), el("ol", {},
      el("li", {}, "Create a free account at ", el("a", { href: "https://azure.microsoft.com/free/", target: "_blank", rel: "noopener noreferrer" }, "azure.microsoft.com/free"), ". Microsoft asks for a card to check who you are."),
      el("li", {}, "In the ", el("a", { href: "https://portal.azure.com/#create/Microsoft.CognitiveServicesSpeechServices", target: "_blank", rel: "noopener noreferrer" }, "Azure portal"), ", create a Speech resource. Any region works; note which one you choose."),
      el("li", {}, "For the pricing tier, choose ", el("b", {}, "Free F0"), ". It stops at the free amount instead of charging you."),
      el("li", {}, "Open the resource, go to Keys and Endpoint, and copy Key 1 and the Location/Region into the boxes below."))),
    form(hasAzure() ? "Save" : "Connect", async () => {
      const removing = !key.value.trim() && !region.value.trim();
      if (removing && (!hasAzure() || !confirm("Disconnect Azure Speech from this browser?"))) return;
      await setAzure(key.value, region.value);
      toast(removing ? "Azure Speech is disconnected." : "Azure Speech is connected.");
      settings();
    }, field(hasAzure() ? "Replace the key" : "Key 1", key), field("Region", region, hasAzure() ? "Empty both boxes and save to disconnect." : "")));
}

function voiceSettings() {
  const { voice, autoplay: on } = db().settings, place = el("div", {}), auto = el("input", { type: "checkbox", id: "autoplay", checked: on, onchange: () => setting("autoplay", auto.checked) });
  place.append(field("Speaking speed", speedPicker("speed-setting"), "Automatic follows your listening level."), el("p", {}, el("label", { className: "check", htmlFor: "autoplay" }, auto, " Read new text aloud by itself")));
  if (hasAzure()) {
    const names = azureVoices(), pick = el("select", { id: "voice", onchange: async () => { await setting("voice", pick.value); read([["Oi! Eu sou a voz do seu tutor.", "pt"]]); } },
      names.map((n) => el("option", { value: n, selected: n === voice || (!voice && n.includes("Francisca")) }, voiceName(n))));
    place.prepend(field("Voice", pick));
  } else {
    browserVoices().then((list) => {
      const found = pickVoice(list, "pt-br");
      place.prepend(el("div", { className: "row" }, el("span", {}, found ? `Using this browser's voice: ${found.name}.` : "This browser has no Brazilian voice. Open the page in Microsoft Edge, or connect Azure Speech."), found && listen(["Oi! Eu sou a voz do seu tutor.", "pt"])));
    });
  }
  return place;
}

function settings() {
  const daily = el("input", { type: "number", id: "daily", min: 0, max: 100, step: 0.05, required: true, value: db().settings.daily }), monthly = el("input", { type: "number", id: "monthly", min: 0, max: 1000, step: 0.5, required: true, value: db().settings.monthly });
  const file = el("input", { type: "file", id: "file", accept: ".json" });
  show([["", "Settings"]], el("div", { className: "halves" },
    el("div", {}, box("Claude API key", keyForm(settings)), box("Azure Speech", azureForm()), box("Voice", voiceSettings())),
    el("div", {}, box("About you", profileForm("Save", () => toast("Saved. New practice will use it."))),
      box("Spending limits", form("Save", async () => {
        await save((d) => Object.assign(d.settings, { daily: Number(daily.value), monthly: Number(monthly.value) }));
        toast("Limits saved.");
      }, el("div", { className: "row" }, field("Each day, in US dollars", daily), field("Each month", monthly)), soft("The tutor stops asking Claude before it passes either one, in this browser."))),
      box("Skill levels", soft("These move by themselves, so you can leave them alone. A pinned level stays put."), SKILLS.map((skill) => {
        const l = level(skill), score = el("input", { type: "number", id: `score-${skill}`, min: 0, max: 100, required: true, value: Math.round(l.score) }), pinned = el("input", { type: "checkbox", checked: l.pinned });
        const node = el("form", {
          className: "override", onsubmit: (e) => {
            e.preventDefault();
            run(node, "", async () => {
              const value = Number(score.value);
              // Results from before a score is set by hand no longer count.
              await save((d) => Object.assign(d.skills.find((x) => x.skill === skill), { score: value, band: bandFor(value), pinned: pinned.checked, score_since: d.last_id, band_since: d.last_id }));
              toast(`${capital(skill)} is now ${bandFor(value)}.`);
            });
          },
        }, el("label", { htmlFor: score.id }, capital(skill)), score, el("label", { className: "check" }, pinned, " Pin"), el("button", { className: "grey" }, "Set"), statusLine());
        return node;
      })),
      box("Backup", el("p", {}, "Your progress lives in this browser. Save a copy now and then, or use one to move to another device. Keys are not included."),
        button("Save a backup", () => download(`ptbr-tutor-${today()}.json`, backup(), "application/json"), "grey"),
        form("Load this backup", async () => {
          if (!file.files[0]) throw new Error("Choose a backup file first.");
          if (!confirm("Replace everything in this browser with the backup?")) return;
          await restore(await file.files[0].text());
          toast("The backup is loaded.");
          location.hash = "#/";
        }, field("Backup file", file)),
        button("Erase my progress", async () => {
          if (!confirm("Erase all progress, flashcards and history in this browser? This cannot be undone.")) return;
          await erase();
          location.hash = "#/";
          route();
        }, "plain")))));
}

const welcome = () => show([["", "Welcome"]], el("div", { className: "welcome" }, box("Bem-vindo!",
  el("div", { className: "lead" }, icon("tucano", 120), el("p", {}, "This tutor teaches you Brazilian Portuguese by talking, listening, reading and writing. It works out your level by itself. Tell it a little about you to begin.")),
  profileForm("Start learning", () => { if (location.hash === "#/" || !location.hash) route(); else location.hash = "#/"; }))));

/* ---- moving around ---- */

function header() {
  const section = location.hash.split(/[/?]/)[1] || "";
  const s = section === "session" && db().sessions.find((x) => x.id === Number(location.hash.split("/")[2]));
  const current = s ? MODES[s.mode][1] : { mistakes: "progress", history: "progress", costs: "progress" }[section] || section;
  document.getElementById("tabs").replaceChildren(...[["", "Home"], ...Object.entries(TABS)].map(([key, name]) => el("a", { href: `#/${key}`, ariaCurrent: key === current ? "page" : null }, name)));
  const spent = spend();
  document.getElementById("spend").textContent = `$${spent.today.toFixed(2)} today`;
  const banner = document.getElementById("banner");
  banner.hidden = hasKey() || !db().learner || section === "settings";
}

async function route() {
  stopMic();
  hush();
  const [path] = location.hash.replace(/^#\//, "").split("?"), here = location.hash, moved = route.last !== here;
  route.last = here;
  try {
    await reload();
    if (location.hash !== here) return;
    header();
    if (!db().learner) return welcome();
    const id = path.match(/^session\/(\d+)$/)?.[1];
    if (id) sessionPage(Number(id));
    else (pages[path] || home)();
    if (moved && !(id && tutor.turnsOf(Number(id)).length > 1)) window.scrollTo(0, 0);
  } catch (error) {
    show([["", "Problem"]], box("Something went wrong", el("p", { className: "error" }, error.message), link("#/", "Go home")));
  }
}

watchSpeech((on) => (document.getElementById("stop").hidden = !on));
document.getElementById("stop").addEventListener("click", hush);
window.addEventListener("hashchange", route);
window.addEventListener("unhandledrejection", (e) => toast(e.reason?.message));

try {
  await open();
  await route();
} catch (error) {
  main.replaceChildren(el("p", { className: "error" }, error.message));
}
