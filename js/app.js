// The pages, and which address shows which.
import { ankiFile, due, nextInterval, removeCard, review } from "./cards.js";
import { hasKey, setKey, spend } from "./claude.js";
import { AZURE_FREE, BANDS, ELEVEN_FREE, SKILLS } from "./config.js";
import { GRAMMAR, SOUNDS } from "./content.js";
import { level } from "./levels.js";
import { azureRegion, azureVoices, browserVoices, canListen, closeEar, hasAzure, hasEleven, hearsBoth, hush, pickVoice, setAzure, setEleven, used, voiceName } from "./speech.js";
import { backup, bandFor, cleanNames, db, erase, open, reload, restore, save, streak, today } from "./store.js";
import * as tutor from "./tutor.js";
import { box, button, capital, cardPicker, date, el, field, fix, icon, link, listen, marked, meter, mic, micNext, micNow, micRest, micUnpause, phraseCard, plural, pt, read, run, setting, soft, speedPicker, statusLine, stopMic, table, toast } from "./ui.js";

const main = document.getElementById("main");
const NAV = { "": "Lesson", cards: "Flashcards", progress: "Progress", settings: "Settings" };

let speakNext = false; // the page about to open should read the tutor's new message aloud

function show(title, ...children) {
  document.title = title ? `${title} - PT-BR Tutor` : "PT-BR Tutor";
  document.body.classList.toggle("at-desk", main.dataset.view === "desk");
  main.replaceChildren(...children.flat(Infinity).filter(Boolean));
}

/* ---- the desk ---- */

let draft = { id: 0, text: "" }; // what is typed but not sent, kept while the learner looks at another page
let viewing = 0; // the sheet the learner turned to, or 0 for the one the tutor put in front

const punctuation = /^[.,;:!?…)”]/;
const speech = (say) => el("p", {}, say.flatMap((p, i) => [i && !punctuation.test(p.text) ? " " : "", p.lang === "pt" ? pt(p.text, "span", "pt") : p.text]));

// Everything one message says, in order: the talk, then what the learner should repeat or listen to.
function aloud(s, reply) {
  const items = reply.say.map((p) => [p.text, p.lang]), desk = tutor.deskOf(s);
  const said = items.some(([text, lang]) => lang === "pt" && text === reply.target_pt); // no need to hear it twice
  if (["repeat", "listen"].includes(reply.ask) && reply.target_pt && !said) items.push([reply.target_pt, "pt"]);
  else if (reply.ask === "listen" && desk) items.push(...desk.lines.map((l) => [l.pt, "pt"]));
  return items;
}

const spokenWords = (list) => el("p", { className: "marks", lang: "pt-BR" }, list.map((w) =>
  el("span", { className: w.score === null ? "" : w.missed || !w.score ? "missed" : w.score >= 80 ? "right" : w.score >= 60 ? "nearly" : "wrong" }, w.word)));

function exchange(s, t) {
  const { reply } = t, own = t.learner_text !== null && el("div", { className: `me ${t.quiet ? "quiet" : ""}` },
    t.words ? spokenWords(t.words) : el("p", {}, t.learner_text),
    t.unclear?.length > 0 && el("p", { className: "small unclear" }, "Not clear: ", t.unclear.map((w) => [listen([w, "pt"]), pt(w, "b"), " "])),
    (!reply.held || s.ended_at) && reply.corrections.map((c) => fix(c, t.spoken && !s.ended_at && button("I didn't say that", async (e) => {
      await tutor.notSaid(t.id, c);
      e.target.closest(".fix").remove();
    }, "plain small"))));
  return [own, el("div", { className: "tutor" }, listen(...aloud({ ...s, data: { ...s.data, sheet: reply.sheet } }, reply)), speech(reply.say),
    s.ended_at && reply.target_pt && pt(reply.target_pt, "p", "pt"))];
}

function desk(s) {
  const { id, data } = s, turns = tutor.turnsOf(id), last = turns.at(-1), { reply } = last, ended = Boolean(s.ended_at), sheet = tutor.deskOf(s);
  let language = reply.answer_lang;

  const log = el("div", { className: "log" }, turns.map((t) => exchange(s, t)));
  const paperPlace = el("section", { className: "paper-side", ariaLabel: "Papers" });
  const redrawPaper = () => paperPlace.replaceChildren(...papers(s, { hand, redraw: redrawPaper }));

  // Shows the learner's message at once, then the tutor's answer when it comes.
  async function send(message, shown) {
    const waiting = [shown && el("div", { className: "me" }, el("p", {}, shown)), el("div", { className: "tutor thinking", role: "status" }, "Your tutor is thinking…")].filter(Boolean);
    const controls = [...main.querySelectorAll("button:not(.pause), textarea, input")].filter((c) => !c.disabled); // listening can be paused at any time
    controls.forEach((c) => (c.disabled = true));
    status.textContent = "";
    log.append(...waiting);
    toEnd();
    try {
      const notice = await tutor.send(id, message);
      if (!message.button) draft = { id: 0, text: "" };
      viewing = 0;
      prepare(id);
      toast(notice);
      redraw(id, true);
    } catch (error) {
      waiting.forEach((w) => w.remove());
      controls.forEach((c) => (c.disabled = false));
      if (message.heard && reply.ask !== "repeat") input.value = message.heard.text; // so it need not be said again
      status.textContent = error.message;
    }
  }
  const hand = (answers) => (answers.some((a) => a?.trim()) ? send({ answers }) : toast("Write something on the paper first."));

  const input = el("textarea", {
    id: "message", rows: 2, maxLength: 6000, placeholder: "Type your answer, or ask anything", ariaLabel: "Your message", value: draft.id === id ? draft.text : "",
    oninput: () => {
      draft = { id, text: input.value };
      micRest(); // typing now, so nobody is talking
    },
    onkeydown: (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        say();
      }
    },
  });
  const say = () => input.value.trim() && send({ text: input.value.trim() }, input.value.trim());
  const again = (kind, options) => {
    tutor.addHelp(id, kind);
    read(aloud(s, reply), options);
  };
  const status = el("p", { className: "status error", role: "status" });
  const languages = el("div", { className: "switch", role: "group", ariaLabel: "The language you are about to speak" }, [["pt", "Portuguese"], ["en", "English"]].map(([code, name]) =>
    el("button", { type: "button", ariaPressed: String(code === language), onclick: (e) => {
      language = code;
      for (const b of languages.children) b.ariaPressed = String(b === e.currentTarget);
    } }, name)));
  const repeating = reply.ask === "repeat";
  const free = el("input", { type: "checkbox", id: "handsfree", checked: db().settings.handsfree, onchange: async () => {
    await setting("handsfree", free.checked);
    micUnpause();
    if (!free.checked) return micRest();
    micNext();
    micNow();
  } });

  const task = repeating ? el("div", { className: "task" }, el("span", {}, "Say this"), pt(reply.target_pt, "b"), listen([reply.target_pt, "pt"]))
    : reply.ask === "listen" ? el("div", { className: "task" }, el("span", {}, "Listen, then answer"), button("Play it again", () => {
      tutor.addHelp(id, "repeat");
      read(aloud({ ...s }, { ...reply, say: [] }));
    }))
      : reply.ask === "sheet" ? el("div", { className: "task" }, el("span", {}, "Work on the paper, then press “Hand it in”.")) : null;

  const composer = !ended && el("div", { className: "composer" },
    data.over ? el("div", { className: "task" }, el("span", {}, "That's the end of the lesson."), button("See my notes", () => finish(id), "main")) : task,
    el("div", { className: "speak" },
      mic((heard) => send({ heard }, repeating ? "" : heard.text), () => (repeating ? { reference: reply.target_pt } : { expect: language })),
      canListen() && el("label", { className: "check", htmlFor: "handsfree" }, free, " Hands-free"), !repeating && canListen() && !hearsBoth() && languages),
    el("div", { className: "type" }, input, button("Send", say, "main")),
    el("div", { className: "helps" }, button("Repeat", () => again("repeat")), button("Slower", () => again("slower", { slower: true })),
      button("In English", () => send({ button: "english" })), button("I'm stuck", () => send({ button: "stuck" }))),
    status);

  const toEnd = () => log.scrollTo({ top: log.scrollHeight });
  main.dataset.view = "desk";
  redrawPaper();
  show(data.title, el("section", { className: "talk-side", ariaLabel: "Your tutor" },
    el("div", { className: "talk-head" }, el("div", {}, el("h1", {}, data.title), data.goal && el("p", { className: "small soft" }, data.goal)),
      ended ? link("#/", "Back to today") : button("Finish", () => (data.over || confirm("Finish this lesson now? Your tutor will write up your notes.")) && finish(id))),
    log, composer), paperPlace);
  main.classList.toggle("no-paper", !ended && !data.sheets.length && !turns.some((t) => t.reply.jot.length));
  requestAnimationFrame(toEnd);
  paperPlace.querySelector(".here")?.scrollIntoView({ block: "nearest" });
  if (speakNext && !ended) {
    if (reply.ask !== "sheet" && !data.over) micNext(); // it opens when the tutor has finished talking
    if (db().settings.autoplay) read(aloud(s, reply));
    else micNow();
  }
  speakNext = false;
}

async function finish(id) {
  const place = main.querySelector(".composer");
  place.querySelector(".status").remove();
  place.append(statusLine());
  await run(main, "Writing up your notes…", async () => {
    hush();
    toast(await tutor.finish(id));
    draft = { id: 0, text: "" };
    viewing = 0;
    location.hash = `#/session/${id}`;
  });
}

// The plan is written while the learner and tutor are already talking.
const prepare = (id) => tutor.plan(id).catch((error) => toast(`Your lesson sheets could not be prepared: ${error.message}`));

/* ---- the paper ---- */

function papers(s, { hand, redraw: turnTo }) {
  const { data } = s, ended = Boolean(s.ended_at), written = tutor.turnsOf(s.id).flatMap((t) => t.reply.jot);
  const jots = written.filter((j, i) => written.findIndex((x) => x.pt.trim().toLowerCase() === j.pt.trim().toLowerCase()) === i); // each only once
  // Planned sheets stay out of sight until the tutor has put them on the desk.
  const seen = data.sheets.map((sheet, i) => i + 1).filter((n) => ended || n === data.sheet || tutor.turnsOf(s.id).some((t) => t.reply.sheet === n) || n < (data.first_planned || Infinity));
  const current = viewing || (ended ? -1 : data.sheet), sheet = data.sheets[current - 1];
  const tab = (n, name) => el("button", { type: "button", ariaPressed: String(n === current), onclick: () => { viewing = n; turnTo(); } }, name);
  const tabs = seen.length + ended > 1 && el("div", { className: "sheets" }, ended && tab(-1, "Notes"), seen.map((n) => tab(n, data.sheets[n - 1].title)));
  return [tabs,
    sheet ? paper(s, sheet, current, hand) : ended ? notes(s) : !jots.length && el("div", { className: "paper blank" }, soft(data.sheets.length ? "The papers are put away. Just talk." : "Your tutor will put papers here.")),
    jots.length > 0 && el("aside", { className: "jots" }, el("h2", {}, "Your tutor's notes"), el("ul", {}, jots.map((j) => el("li", {}, listen([j.pt, "pt"]), pt(j.pt, "b"), " ", el("span", { className: "soft" }, j.en))))),
  ].filter(Boolean);
}

const GAP = /_{2,}/;
function paper(s, sheet, number, hand) {
  const { id, ended_at } = s, live = !ended_at && number === s.data.sheet, done = sheet.marks || ended_at, hidden = sheet.kind === "listening" && !sheet.opened && !ended_at;
  const fields = [], all = sheet.lines.map((l) => [l.pt, "pt"]), wide = sheet.kind === "writing";
  const answer = (i, tag = "input") => {
    const node = el(tag, { ...(tag === "input" ? { type: "text" } : { rows: 6 }), id: `answer${i}`, lang: "pt-BR", spellcheck: false, autocomplete: "off", maxLength: 3000, ariaLabel: `Answer ${i + 1}`, value: sheet.given[i] || "", disabled: !live,
      onchange: () => tutor.keepAnswer(id, number, i, node.value) });
    return (fields[i] = node);
  };
  const line = (l, i) => {
    const text = () => {
      if (sheet.kind !== "exercise") return pt(l.pt, "span", "pt");
      const right = sheet.marks?.[i] === 1, gap = done
        ? el("span", {}, sheet.given[i] && !right && [el("del", {}, sheet.given[i]), " "], el(right ? "b" : "ins", { className: right ? "right" : "" }, l.answer)) : answer(i);
      const [before, after = ""] = GAP.test(l.pt) ? l.pt.split(GAP) : [`${l.pt} `];
      return el("span", { className: "pt", lang: "pt-BR" }, before, gap, after);
    };
    return el("li", { className: live && s.data.line === i + 1 ? "here" : "" },
      (sheet.kind !== "exercise" || done) && listen([l.pt.replace(GAP, l.answer), "pt"]), l.speaker && el("b", { className: "who" }, l.speaker), text(),
      l.en && el("div", { className: "en", hidden: sheet.kind !== "notes" && sheet.kind !== "exercise" }, l.en));
  };
  const page = el("article", { className: `paper ${sheet.kind}` }, el("h2", {}, sheet.title), el("p", { className: "task-line" }, sheet.task_en));
  if (hidden) {
    page.append(el("div", { className: "row" }, button("Play it", () => read(all), "main"), button("Slower", () => read(all, { slower: true })),
      button("Show the words", async () => {
        await tutor.openText(id, number);
        redraw(id);
      })), soft("Listen first. The words stay hidden until you ask for them."));
    return page;
  }
  if (["dialogue", "text", "listening"].includes(sheet.kind)) {
    const english = button("Show English", () => {
      const showing = english.textContent === "Hide English";
      for (const n of page.querySelectorAll(".en")) n.hidden = showing;
      english.textContent = showing ? "Show English" : "Hide English";
    });
    page.append(el("div", { className: "row" }, button("Play it", () => read(all)), english));
  }
  if (sheet.lines.length) page.append(el(wide ? "ul" : "ol", { className: "lines" }, sheet.lines.map(line)));
  if (wide) page.append(done || sheet.marks ? pt(sheet.given[0] || "", "p", "written") : answer(0, "textarea"));
  if (live && !sheet.marks && ["exercise", "writing"].includes(sheet.kind)) page.append(button("Hand it in", () => hand(fields.map((f) => f.value)), "main"));
  return page;
}

// What the learner takes home: the write-up, the corrections, and words to keep.
function notes(s) {
  const turns = tutor.turnsOf(s.id), fixes = turns.flatMap((t) => t.reply.corrections);
  return el("article", { className: "paper" }, el("h2", {}, "Lesson notes"), el("p", { className: "small soft" }, date(s.started_at)),
    s.data.note ? [el("p", {}, listen([s.data.note]), s.data.note), s.data.next && el("p", {}, el("b", {}, "Next time: "), s.data.next)] : soft("Too short for a write-up this time."),
    cardPicker(s.id, () => redraw(s.id)),
    fixes.length > 0 && [el("h3", {}, "Corrections"), fixes.map((c) => fix(c))]);
}

/* ---- sitting down ---- */

function home() {
  const live = tutor.openSession();
  if (live) return desk(live);
  const { learner, notes: past } = db(), last = past.at(-1), cards = due().length, first = !learner.met;
  const wish = el("input", { type: "text", id: "wish", maxLength: 300, placeholder: "For example: ordering food, or the past tense" });
  const begin = (mode, busy) => run(scope, busy, async () => {
    const id = await tutor.start(mode, wish.value.trim());
    micUnpause();
    prepare(id);
    viewing = 0;
    redraw(id, true);
  });
  const scope = first ? el("div", { className: "sit" }, el("h1", {}, learner.name ? `Oi, ${learner.name}!` : "Oi!"),
    el("p", {}, "Before your first lesson, let's talk for about ten minutes. I'd like to know what you want Portuguese for, and hear what you can already do."),
    el("p", {}, "Answer out loud or by typing, in English or Portuguese. If something is too hard, just say so."),
    button("Meet your tutor", () => begin("meeting", "Your tutor is on the way…"), "main big"), statusLine(),
    button("Skip this and go straight to a lesson", async () => { await tutor.skipMeeting(); route(); }, "plain"))
    : el("div", { className: "sit" }, el("h1", {}, learner.name ? `Oi, ${learner.name}!` : "Oi!"),
      el("p", {}, last?.next || "Ready when you are."),
      field("Anything you'd like to work on today? (optional)", wish),
      el("div", { className: "row" }, button("Start the lesson", () => begin("lesson", "Your tutor is sitting down…"), "main big"), button("Just talk", () => begin("chat", "Your tutor is sitting down…"), "big")), statusLine(),
      cards > 0 && el("p", {}, link("#/cards", `${plural(cards, "flashcard")} to review`)));
  main.dataset.view = "desk";
  main.classList.remove("no-paper");
  show("", el("section", { className: "talk-side" }, scope), el("section", { className: "paper-side" }, el("article", { className: "paper" }, last ? [
    el("h2", {}, "From last time"), el("p", { className: "small soft" }, date(last.created_at)), el("p", {}, listen([last.text]), last.text),
    db().errors.length > 0 && [el("h3", {}, "Worth another look"), [...db().errors].sort((a, b) => b.last_seen.localeCompare(a.last_seen)).slice(0, 5).map((e) => fix({ original: e.original, corrected: e.correction, reason_en: e.reason }))],
    last.session_id && el("p", {}, link(`#/session/${last.session_id}`, "Open those notes")),
  ] : [el("h2", {}, "How a lesson works"), el("ul", { className: "how" },
    el("li", {}, "Your tutor talks to you and leads the lesson."), el("li", {}, "Papers appear here, and you go through them together."),
    el("li", {}, "When your tutor stops talking, just answer, and stop when you finish. You can also type."), el("li", {}, "Ask anything at any time, in English or Portuguese."), el("li", {}, "Leave whenever you like. The lesson waits for you."))])));
}

// Draws a session again after a change, unless the learner has moved to another page.
function redraw(id, speak = false) {
  if (!["", "#/", `#/session/${id}`].includes(location.hash)) return;
  speakNext = speak;
  route();
}

/* ---- flashcards ---- */

const gapText = (text) => {
  const [before, after = ""] = text.split(GAP);
  return el("p", { className: "phrase", lang: "pt-BR" }, before, el("span", { className: "gap" }), after);
};

function cards() {
  const ready = due(), card = ready[0], all = db().cards, scope = el("div", { className: "flash" });
  if (card) {
    const toEnglish = card.kind === "word" && card.reps % 2 === 1; // each word is asked both ways in turn
    const phrase = card.kind === "phrase", meaning = phrase && card.reps % 2 === 1; // a phrase is asked both ways in turn
    const back = el("div", { hidden: true }, phrase ? [el("p", { className: "phrase", lang: "pt-BR" }, marked(card.example, card.used)), el("p", {}, card.example_en), el("p", {}, pt(card.pt, "b"), ` = ${card.en}`), card.note && soft(card.note)] : [pt(card.pt, "p", "phrase"), card.kind === "word" ? [el("p", {}, card.en), card.example && pt(card.example, "p", "soft")] : el("p", {}, card.en)], phrase ? listen([card.example, "pt"]) : listen([card.pt, "pt"], [card.example, "pt"]),
      el("div", { className: "row center" }, ["Again", "Hard", "Good", "Easy"].map((label, n) => {
        const days = nextInterval(card, n);
        return el("button", { type: "button", className: n === 2 ? "main" : "", onclick: () => run(scope, "", async () => { await review(card.id, n); if (location.hash === "#/cards") route(); }) },
          label, el("small", {}, days ? plural(days, "day") : "5 minutes"));
      })));
    const flip = button("Show the answer", () => {
      flip.hidden = true;
      if (phrase) scope.querySelector(".face").hidden = true; // the answer repeats the whole sentence
      back.hidden = false;
      if (db().settings.autoplay) read([[phrase ? card.example : card.pt, "pt"]]);
    }, "main big");
    scope.append(el("div", { className: "face" }, meaning ? [el("p", { className: "phrase", lang: "pt-BR" }, marked(card.example, card.used)), listen([card.example, "pt"]), soft("What does this mean?")]
      : phrase ? [el("p", {}, card.example_en), gapText(card.front), soft(`What goes in the gap? (${card.en})`)] : card.kind === "word" ? (toEnglish ? [pt(card.pt, "p", "phrase"), listen([card.pt, "pt"])] : [el("p", { className: "phrase" }, card.en), soft("How do you say it in Portuguese?")])
      : card.front ? [gapText(card.front), soft("What goes in the gap? Before, you put “", pt(card.wrong), "”.")] : [pt(card.wrong, "p", "phrase"), soft("What is wrong with this?")]), flip, back, statusLine());
  }
  const earlier = tutor.withoutCards(), picker = box("From earlier lessons", el("p", {}, "Your tutor can go back through them and pick phrases worth a card. This costs less than a cent."),
    button("Pick cards", () => run(picker, "Reading your earlier lessons…", async () => {
      for (const s of earlier) await tutor.pickCards(s.id);
      toast("Done.");
      if (location.hash === "#/cards") route();
    }), "main"), statusLine());
  show("Flashcards", el("div", { className: "two" },
    el("div", {}, card ? box(`${plural(ready.length, "card")} to review`, scope) : box("Flashcards", el("p", {}, all.length ? "You're up to date. Cards come back just before you would forget them." : "At the end of a lesson your tutor picks a few phrases worth keeping. They appear here in a full sentence, with what it means.")),
      earlier.length > 0 && picker,
      cardPicker(undefined, () => { if (location.hash === "#/cards") route(); })),
    el("div", {}, box("Your cards", el("p", {}, `${plural(all.length, "card")} in all.`), all.length > 0 && [button("Save for Anki", () => download("ptbr-tutor-anki.txt", ankiFile(), "text/plain")),
      soft("In Anki, use File, then Import."), el("details", {}, el("summary", {}, "See them all"), el("ul", { className: "links" }, [...all].reverse().map((c) => el("li", {}, listen([c.pt, "pt"]), c.kind === "phrase" ? phraseCard(c) : pt(c.pt, "b"), " ", button("Delete", async () => {
        if (!confirm(`Delete the card “${c.pt}”?`)) return;
        await removeCard(c.id);
        route();
      }, "plain")))))]))));
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  el("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/* ---- progress ---- */

const progressTabs = (here) => el("div", { className: "switch subtabs" }, [["#/progress", "Overview"], ["#/mistakes", "Mistakes"], ["#/history", "Lessons"], ["#/costs", "Costs"]].map(([href, name]) =>
  el("a", { href, ariaCurrent: href === here ? "page" : null }, name)));

const levels = () => SKILLS.map((skill) => {
  const l = level(skill);
  return el("div", { className: "level" }, el("div", {}, el("b", {}, capital(skill)), el("span", {}, l.band)), meter(l.score / 100, `${capital(skill)}: ${Math.round(l.score)} of 100`));
});

function progress() {
  const { days, grammar, sounds, notes: past } = db(), calendar = [];
  for (let i = 27; i >= 0; i--) {
    const day = new Date();
    day.setDate(day.getDate() - i);
    const count = days[day.toLocaleDateString("sv")];
    calendar.push(el("span", { className: count ? "on" : "", title: `${day.toLocaleDateString([], { dateStyle: "medium" })}: ${count ? "practised" : "nothing"}` }, day.getDate()));
  }
  const tried = SOUNDS.filter((s) => sounds[s.id]);
  show("Progress", progressTabs("#/progress"), el("div", { className: "three" },
    el("div", {}, box("Your levels", levels(), soft("Your tutor moves these as you go. They run from Pre-A1 to B2.")),
      box("Last four weeks", el("div", { className: "calendar" }, calendar), el("p", {}, streak() ? `${plural(streak(), "day")} in a row.` : "No streak yet."))),
    el("div", {}, box("Grammar", BANDS.map((band) => {
      const points = GRAMMAR.filter((g) => g.band === band);
      return el("details", { open: band === level("writing").band }, el("summary", {}, `${band}: ${points.filter((g) => grammar[g.id]).length} of ${points.length} covered`),
        el("ul", { className: "topics" }, points.map((g) => el("li", { className: grammar[g.id] ? "done" : "" }, g.name, grammar[g.id] && el("small", {}, ` ${Math.round(grammar[g.id].mastery * 100)}%`)))));
    }))),
    el("div", {}, past.length > 0 && box("From your tutor", [...past].reverse().slice(0, 4).map((n) => el("div", { className: "fix" }, el("b", {}, date(n.created_at)), el("p", {}, n.text)))),
      box("Your sounds", tried.length ? tried.map((s) => el("div", { className: "level" }, el("div", {}, el("b", { lang: "pt-BR" }, s.name), el("span", {}, `${Math.round(sounds[s.id].average)}`)), meter(sounds[s.id].average / 100)))
        : soft(hasAzure() ? "These fill in as you speak." : "Connect Azure Speech in Settings to have your pronunciation scored.")))));
}

function mistakes() {
  const rows = [...db().errors].sort((a, b) => b.last_seen.localeCompare(a.last_seen));
  show("Mistakes", progressTabs("#/mistakes"), box("Your mistakes", soft("Your tutor works these into new sentences until they stick."),
    rows.length ? table(["Mistake", "Kind", "Why", "Seen", ""], rows.map((r) => [
      el("div", { lang: "pt-BR" }, listen([r.correction, "pt"]), el("del", {}, r.original), " ", el("ins", {}, r.correction)), r.type, r.reason, `${r.times_seen}×`, button("Remove", async () => { await tutor.removeMistake(r.id); route(); }, "plain")]), [3]) : el("p", {}, "None yet.")));
}

function history() {
  const rows = db().sessions.filter((s) => tutor.LIVE.includes(s.mode)).reverse().slice(0, 200);
  show("Lessons", progressTabs("#/history"), box("Your lessons", rows.length ? table(["When", "Lesson", ""], rows.map((s) => [
    date(s.started_at), link(s.ended_at ? `#/session/${s.id}` : "#/", s.data.title), s.ended_at ? "Finished" : "Still open"])) : el("p", {}, "None yet.")));
}

const NAMES = { tutor: "Talking with your tutor", wrap: "Lesson notes", cards: "Picking flashcards", lesson: "Preparing lessons", assess: "Finding your level" };

function costs() {
  const { usage, settings: limits } = db(), spent = spend(), azure = used("azure"), eleven = used("eleven"), days = new Map();
  const gauge = (label, used, limit, text) => el("div", { className: "level" }, el("div", {}, el("b", {}, label), el("span", {}, text)), meter(limit ? used / limit : 1));
  for (const r of usage) {
    const task = NAMES[r.task] || "Earlier version", key = `${r.date} ${task}`, row = days.get(key) || { date: r.date, task, calls: 0, cost: 0 };
    row.calls += 1;
    row.cost += r.cost;
    days.set(key, row);
  }
  const rows = [...days.values()].sort((a, b) => b.date.localeCompare(a.date) || b.cost - a.cost).slice(0, 120);
  show("Costs", progressTabs("#/costs"), el("div", { className: "two" },
    el("div", {}, box("Claude", gauge("Today", spent.today, limits.daily, `$${spent.today.toFixed(3)} of $${limits.daily.toFixed(2)}`), gauge("This month", spent.month, limits.monthly, `$${spent.month.toFixed(2)} of $${limits.monthly.toFixed(2)}`),
      soft("Nothing is sent if it could go past a limit. ", link("#/settings", "Change the limits"), "."),
      rows.length > 0 && table(["Day", "What", "Requests", "Cost"], rows.map((r) => [r.date, r.task, r.calls, `$${r.cost.toFixed(4)}`]), [2, 3]))),
    el("div", {}, box("ElevenLabs", hasEleven() ? [gauge("Your speech", eleven.seconds, ELEVEN_FREE.seconds, `${Math.round(eleven.seconds / 60)} of 270 minutes`),
      soft("The free amount for a month, which ElevenLabs counts from the day you signed up.")] : el("p", {}, "Not connected. ", link("#/settings", "Set it up"), ".")),
    box("Azure Speech", hasAzure() ? [gauge("Voice", azure.chars, AZURE_FREE.chars, `${Math.round(azure.chars / 1000)}K of 500K letters`), gauge("Your speech", azure.seconds, AZURE_FREE.seconds, `${Math.round(azure.seconds / 60)} of 300 minutes`),
      soft("The free amounts for this month. When one runs out, the tutor uses your browser's own voice or hearing instead.")] : el("p", {}, "Not connected. ", link("#/settings", "Set it up"), ".")))));
}

/* ---- settings and first visit ---- */

function form(submit, action, ...children) {
  const node = el("form", {
    onsubmit: (e) => {
      e.preventDefault();
      run(node, "Saving…", action);
    },
  }, children, el("button", { className: "main" }, submit), statusLine());
  return node;
}

const NAME_NOTE = "Your tutor uses it and listens for it. It is sent to Claude and to the speech services you connect.";

function profileForm() {
  const { name = "", names, interests = "", goals = "" } = db().learner;
  const inputs = {
    name: el("input", { type: "text", id: "name", maxLength: 40, value: name }), names: el("textarea", { id: "names", rows: 2, maxLength: 2000, value: names.join(", ") }),
    interests: el("textarea", { id: "interests", rows: 2, maxLength: 1000, value: interests }), goals: el("textarea", { id: "goals", rows: 2, maxLength: 1000, value: goals }),
  };
  return form("Save", async () => {
    await save((d) => Object.assign(d.learner, Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()])), { names: cleanNames(inputs.names.value.split(/[,\n]/)) }));
    toast("Saved. Your next lesson will use it.");
  }, field("Your first name (optional)", inputs.name, NAME_NOTE), field("Other names you say", inputs.names, "Your town, family, friends, workplace, with commas between them. Your tutor adds to these, and listens for them. They are sent to the same places."), field("What are you interested in?", inputs.interests), field("What do you want Portuguese for?", inputs.goals));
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

function elevenForm() {
  const key = el("input", { type: "password", id: "eleven-key", autocomplete: "off", spellcheck: false });
  const site = (path, text) => el("a", { href: `https://elevenlabs.io${path}`, target: "_blank", rel: "noopener noreferrer" }, text);
  return el("div", {}, el("p", {}, hasEleven() ? "Connected. ElevenLabs writes down what you say, mistakes included." : "Optional, and free for 4.5 hours of your speech a month. It writes down what you really say, so your tutor sees your mistakes, and you can mix English and Portuguese. It also hears names of people and places far better than Azure."),
    el("details", { open: !hasEleven() }, el("summary", {}, "How to get a key, and your privacy"), el("ol", {},
      el("li", {}, "Create a free account at ", site("/", "elevenlabs.io"), "."),
      el("li", {}, "Create a key on the ", site("/app/settings/api-keys", "API keys page"), ". If you limit what it may do, allow Speech to Text."),
      el("li", {}, "ElevenLabs may train its models on recordings from free accounts. To stop that, press your profile icon there, then ", el("b", {}, "Terms and privacy"), " and ", el("b", {}, "Data use"), ", and turn off \"Improve the models for everyone\"."))),
    form(hasEleven() ? "Save" : "Connect ElevenLabs", async () => {
      const removing = !key.value.trim();
      if (removing && (!hasEleven() || !confirm("Disconnect ElevenLabs from this browser?"))) return;
      await setEleven(key.value);
      toast(removing ? "ElevenLabs is disconnected." : "ElevenLabs is connected.");
      settings();
    }, field(hasEleven() ? "Replace the key" : "Paste your key", key, hasEleven() ? "Empty the box and save to disconnect." : "It stays in this browser and is sent only to ElevenLabs.")));
}

function azureForm() {
  const key = el("input", { type: "password", id: "azure-key", autocomplete: "off", spellcheck: false }), region = el("input", { type: "text", id: "azure-region", value: azureRegion(), placeholder: "brazilsouth", spellcheck: false });
  return el("div", {}, el("p", {}, hasAzure() ? "Connected. Your tutor uses Azure's voices and scores your pronunciation." : "Optional, and free for this much use. It scores your pronunciation and gives your tutor better Brazilian voices in every browser. Without ElevenLabs, it also writes down what you say."),
    el("details", { open: !hasAzure() }, el("summary", {}, "How to get a key"), el("ol", {},
      el("li", {}, "Create a free account at ", el("a", { href: "https://azure.microsoft.com/free/", target: "_blank", rel: "noopener noreferrer" }, "azure.microsoft.com/free"), ". Microsoft asks for a card to check who you are."),
      el("li", {}, "In the ", el("a", { href: "https://portal.azure.com/#create/Microsoft.CognitiveServicesSpeechServices", target: "_blank", rel: "noopener noreferrer" }, "Azure portal"), ", create a Speech resource. Any region works; note which one you choose."),
      el("li", {}, "For the pricing tier, choose ", el("b", {}, "Free F0"), ". It stops at the free amount instead of charging you."),
      el("li", {}, "Open the resource, go to Keys and Endpoint, and copy Key 1 and the Location/Region into the boxes below."))),
    form(hasAzure() ? "Save" : "Connect Azure", async () => {
      const removing = !key.value.trim() && !region.value.trim();
      if (removing && (!hasAzure() || !confirm("Disconnect Azure Speech from this browser?"))) return;
      await setAzure(key.value, region.value);
      toast(removing ? "Azure Speech is disconnected." : "Azure Speech is connected.");
      settings();
    }, field(hasAzure() ? "Replace the key" : "Key 1", key), field("Region", region, hasAzure() ? "Empty both boxes and save to disconnect." : "")));
}

// Full of the sounds that differ most across Brazil: "s" before a consonant or at the end, and "r" before one.
const SAMPLE = "Oi! As festas das escolas começam às três da tarde, mesmo em março.";

function voiceSettings() {
  const { voice, autoplay: on } = db().settings, place = el("div", {}), auto = el("input", { type: "checkbox", id: "autoplay", checked: on, onchange: () => setting("autoplay", auto.checked) });
  const quiet = el("select", { id: "quiet", onchange: () => setting("quiet", Number(quiet.value)) }, [[1.2, "Short"], [0, "Normal, about 2 seconds"], [3.5, "Long"], [5, "Very long"]].map(([value, text]) => el("option", { value, selected: db().settings.quiet === value }, text)));
  place.append(field("Speaking speed", speedPicker("speed-setting"), "Automatic follows your listening level."), el("p", {}, el("label", { className: "check", htmlFor: "autoplay" }, auto, " Read new text aloud by itself")),
    field("How long a pause ends your turn", quiet, "In a lesson. Choose longer if you get cut off while thinking."));
  if (hasAzure()) {
    const names = azureVoices(), pick = el("select", { id: "voice", onchange: async () => { await setting("voice", pick.value); read([[SAMPLE, "pt"]]); } },
      names.map((n) => el("option", { value: n, selected: n === voice || (!voice && n.includes("Francisca")) }, voiceName(n))));
    place.prepend(field("Voice", pick));
  } else {
    browserVoices().then((list) => {
      const found = pickVoice(list, "pt-br");
      place.prepend(el("div", { className: "row" }, el("span", {}, found ? `Using this browser's voice: ${found.name}.` : "This browser has no Brazilian voice. Open the page in Microsoft Edge, or connect Azure Speech."), found && listen([SAMPLE, "pt"])));
    });
  }
  return place;
}

function settings() {
  const daily = el("input", { type: "number", id: "daily", min: 0, max: 100, step: 0.05, required: true, value: db().settings.daily }), monthly = el("input", { type: "number", id: "monthly", min: 0, max: 1000, step: 0.5, required: true, value: db().settings.monthly });
  const file = el("input", { type: "file", id: "file", accept: ".json" });
  show("Settings", el("div", { className: "halves" },
    el("div", {}, box("Claude API key", keyForm(settings)), box("ElevenLabs", elevenForm()), box("Azure Speech", azureForm()), box("Voice", voiceSettings())),
    el("div", {}, box("About you", profileForm()),
      box("Spending limits", form("Save", async () => {
        await save((d) => Object.assign(d.settings, { daily: Number(daily.value), monthly: Number(monthly.value) }));
        toast("Limits saved.");
      }, el("div", { className: "row" }, field("Each day, in US dollars", daily), field("Each month", monthly)), soft("The tutor stops asking Claude before it passes either one, in this browser."))),
      box("Skill levels", soft("Your tutor moves these, so you can leave them alone. A pinned level stays put."), SKILLS.map((skill) => {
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
        }, el("label", { htmlFor: score.id }, capital(skill)), score, el("label", { className: "check" }, pinned, " Pin"), el("button", {}, "Set"), statusLine());
        return node;
      })),
      box("Backup", el("p", {}, "Your progress lives in this browser. Save a copy now and then, or use one to move to another device. Keys are not included."),
        button("Save a backup", () => download(`ptbr-tutor-${today()}.json`, backup(), "application/json")),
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

function welcome() {
  const name = el("input", { type: "text", id: "name", maxLength: 40 }), key = !hasKey() && el("input", { type: "password", id: "key", autocomplete: "off", spellcheck: false, placeholder: "sk-ant-…" });
  show("Welcome", el("div", { className: "welcome" }, box("Bem-vindo!", el("p", {}, "This is a private Brazilian Portuguese tutor. It talks with you, puts papers in front of you and goes through them with you."),
    form("Continue", async () => {
      if (key) {
        if (!key.value.trim()) throw new Error("Your tutor needs a Claude API key to talk to you.");
        setKey(key.value);
      }
      await save((d) => (d.learner = { name: name.value.trim(), names: [], interests: "", goals: "", met: false }));
      if (["", "#/"].includes(location.hash)) route();
      else location.hash = "#/";
    }, field("Your first name (optional)", name, NAME_NOTE),
    key && field("Claude API key", key, "It stays in this browser and is sent only to Claude.")))));
}

/* ---- moving around ---- */

function header() {
  const section = location.hash.split(/[/?]/)[1] || "", current = { mistakes: "progress", history: "progress", costs: "progress", session: "" }[section] ?? section, cards = due().length;
  document.getElementById("nav").replaceChildren(...Object.entries(NAV).map(([key, name]) => el("a", { href: `#/${key}`, ariaCurrent: key === current ? "page" : null }, name, key === "cards" && cards > 0 && el("small", {}, ` ${cards}`))));
  document.getElementById("spend").textContent = `$${spend().today.toFixed(2)} today`;
  document.getElementById("banner").hidden = hasKey() || !db().learner || section === "settings";
}

const pages = { "": home, cards, progress, mistakes, history, costs, settings };

async function route() {
  stopMic();
  hush();
  const [path] = location.hash.replace(/^#\//, "").split("?"), here = location.hash, moved = route.last !== here;
  route.last = here;
  if (moved) viewing = 0;
  try {
    await reload();
    if (location.hash !== here) return;
    header();
    main.dataset.view = "page";
    main.classList.remove("no-paper");
    if (!db().learner) return welcome();
    const id = path.match(/^session\/(\d+)$/)?.[1];
    if (id) {
      const s = tutor.session(id);
      if (!tutor.LIVE.includes(s.mode)) throw new Error("That practice was made by an earlier version of the tutor.");
      desk(s);
    } else (pages[path] || home)();
    if (moved) window.scrollTo(0, 0);
    if (!main.querySelector(".mic")) closeEar();
  } catch (error) {
    main.dataset.view = "page";
    show("Problem", box("Something went wrong", el("p", { className: "error" }, error.message), link("#/", "Back to your lesson")));
  }
}

const stop = document.getElementById("stop");
stop.addEventListener("click", hush); // then the microphone opens, so this also means "let me talk"
window.addEventListener("hashchange", route);
window.addEventListener("unhandledrejection", (e) => toast(e.reason?.message));

try {
  await open();
  await route();
} catch (error) {
  main.replaceChildren(el("p", { className: "error" }, error.message));
}
