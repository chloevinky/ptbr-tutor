// Speaking and listening. ElevenLabs writes down what the learner says; Azure has the Brazilian voices and scores
// pronunciation. Without their keys, the voice and speech recognition built into the browser do what they can.
import { AZURE_FREE, ENGLISH, LISTENING, MEETING_SPEED, PORTUGUESE } from "./config.js";
import { level } from "./levels.js";
import { db, knownNames, save, today } from "./store.js";

/* ---- the two services ---- */

const saved = (name) => localStorage.getItem(name) || "";
export const azureRegion = () => saved("azure_region");
export const hasAzure = () => Boolean(saved("azure_key") && saved("azure_region"));

// What was used this month of "azure" or "eleven".
export function used(service) {
  const { month, chars = 0, seconds } = db()[service];
  return month === today().slice(0, 7) ? { chars, seconds } : { chars: 0, seconds: 0 };
}

const azureFor = (kind) => hasAzure() && used("azure")[kind] < AZURE_FREE[kind];

const count = (service, kind, amount) => save((d) => {
  const month = today().slice(0, 7);
  if (d[service].month !== month) d[service] = { month, chars: 0, seconds: 0 };
  d[service][kind] += amount;
});

// Sends a request, and again after a moment while the service is busy.
async function send(url, options, unreachable) {
  for (const wait of [...LISTENING.busy, 0]) {
    const response = await fetch(url, { signal: AbortSignal.timeout(30000), ...options }).catch(() => { throw new Error(unreachable); });
    if (response.status !== 429 || !wait) return response;
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

const cleanKey = (text) => text.trim().replace(/^[A-Z][A-Z0-9_]*\s*=\s*/, "").replace(/^["']|["']$/g, "").trim(); // also a line from a .env file

async function azure(url, options) {
  const response = await send(url, { ...options, headers: { "Ocp-Apim-Subscription-Key": saved("azure_key"), ...options?.headers } },
    "Could not reach Azure Speech. Check your internet connection and the region in Settings.");
  if (response.ok) return response;
  if (response.status === 401 || response.status === 403) throw new Error("Azure rejected the key. Check the key and the region in Settings.");
  if (response.status === 429) throw new Error("Azure is too busy right now, or this month's free allowance is used up.");
  throw new Error(`Azure returned an error (${response.status}).`);
}

const host = (kind) => `https://${azureRegion()}.${kind}.speech.microsoft.com`;

// Saves the key and region after checking them, and learns which Brazilian voices they offer. Empty removes them.
export async function setAzure(key, region) {
  key = cleanKey(key);
  region = cleanKey(region).toLowerCase().replaceAll(" ", "");
  if (!key && !region) {
    for (const name of ["azure_key", "azure_region", "azure_voices"]) localStorage.removeItem(name);
    return;
  }
  if (!key || !region) throw new Error("Azure needs both the key and the region.");
  if (!/^[a-z0-9]+$/.test(region)) throw new Error("The region is one word, such as brazilsouth or eastus.");
  const before = [saved("azure_key"), saved("azure_region")];
  localStorage.setItem("azure_key", key);
  localStorage.setItem("azure_region", region);
  try {
    const list = await (await azure(`${host("tts")}/cognitiveservices/voices/list`)).json();
    const names = list.filter((v) => v.Locale === "pt-BR" && /^pt-BR-[A-Za-z]+Neural$/.test(v.ShortName)).map((v) => v.ShortName);
    localStorage.setItem("azure_voices", JSON.stringify(names));
  } catch (error) {
    localStorage.setItem("azure_key", before[0]);
    localStorage.setItem("azure_region", before[1]);
    throw error;
  }
}

export function azureVoices() {
  const names = JSON.parse(saved("azure_voices") || "[]");
  return names.length ? names : ["pt-BR-FranciscaNeural", "pt-BR-AntonioNeural"];
}
export const voiceName = (id) => id.replace(/^pt-BR-|Neural$/g, "").replace(/Multilingual$/, " (multilingual)"); // some names come in both kinds

export const hasEleven = () => Boolean(saved("elevenlabs_key"));
let elevenOff = false; // its free time is used up or it refused the key, so it is left alone until the page is opened again
const elevenReady = () => hasEleven() && !elevenOff;

async function eleven(audio, names = [], key = saved("elevenlabs_key")) {
  const body = new FormData();
  for (const [name, value] of Object.entries({ model_id: "scribe_v3", language_code: "pt", secondary_language_codes: "en", tag_audio_events: "false" })) body.append(name, value);
  for (const name of names) body.append("keyterms", name);
  body.append("file", audio, "turn.wav");
  const response = await send("https://api.elevenlabs.io/v1/speech-to-text", { method: "POST", headers: { "xi-api-key": key }, body },
    "Could not reach ElevenLabs. Check your internet connection.");
  if (response.ok) return response.json();
  const why = await response.text().catch(() => "");
  const spent = /quota|credit/i.test(why), refused = [401, 402, 403].includes(response.status);
  if (key === saved("elevenlabs_key")) elevenOff = spent || refused;
  if (spent) throw new Error("Your free ElevenLabs time is used up for this month.");
  if (/permission/i.test(why)) throw new Error("This ElevenLabs key may not turn speech into text. Allow \"Speech to Text\" for it, or make a new key.");
  if (refused) throw new Error("ElevenLabs rejected the key. Check it in Settings.");
  throw new Error(response.status === 429 ? "ElevenLabs is too busy right now." : `ElevenLabs returned an error (${response.status}).`);
}

// Saves the key after trying it on a second of silence. Empty removes it.
export async function setEleven(key) {
  key = cleanKey(key);
  if (key) await eleven(wav(new Float32Array(16000)), [], key);
  elevenOff = false;
  if (key) localStorage.setItem("elevenlabs_key", key);
  else localStorage.removeItem("elevenlabs_key");
}

/* ---- which language is this text in? ---- */

export function language(text, fallback = "pt") {
  let pt = 0, en = 0;
  for (const w of text.replaceAll("’", "'").toLowerCase().match(/\p{L}+(?:'\p{L}+)?/gu) || []) {
    pt += PORTUGUESE.has(w) + 2 * /[ãõáéíóúâêôàç]/.test(w);
    en += ENGLISH.has(w);
  }
  return pt === en ? fallback : pt > en ? "pt" : "en";
}

// Short pieces with a language each. Portuguese quoted in an English explanation is its own piece.
function pieces([text, lang = "auto"]) {
  if (!text?.trim()) return [];
  if (lang === "auto") lang = language(text);
  const parts = [];
  for (const row of text.split("\n")) {
    if (lang === "pt") {
      parts.push([row, "pt"]);
      continue;
    }
    let at = 0;
    for (const m of row.matchAll(/["“”„«»]([^"“”„«»]+)["“”„«»]/g)) {
      parts.push([row.slice(at, m.index), "en"], [m[1], language(m[1])]);
      at = m.index + m[0].length;
    }
    parts.push([row.slice(at), "en"]);
  }
  return parts.filter(([part]) => /[\p{L}\p{N}]/u.test(part));
}

/* ---- speaking ---- */

const player = new Audio();
let turn = 0; // changes whenever speech is stopped or replaced
let finish = () => {};
let onChange = () => {};
export const watchSpeech = (callback) => (onChange = callback);

export function hush() {
  turn += 1;
  player.pause();
  window.speechSynthesis?.cancel();
  finish();
  onChange(false);
}

const blocked = () => new Error("Your browser blocked the sound. Press Listen to hear it.");

function playUrl(url) {
  return new Promise((resolve, reject) => {
    finish = resolve;
    player.onended = resolve;
    player.onerror = () => reject(new Error("The sound could not be played."));
    player.src = url;
    player.play().catch((e) => {
      if (e.name === "NotAllowedError") reject(blocked());
      else if (e.name !== "AbortError") reject(e);
    });
  });
}

const escape = (text) => text.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);

// One Azure recording for up to 40 pieces, kept in the browser so replays are instant and free.
async function azureClip(group, speed, voice) {
  const body = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="pt-BR">${group.map(([text, lang]) => (lang === "pt"
    ? `<voice name="${voice}"><prosody rate="${Math.round((speed - 1) * 100)}%">${escape(text)}</prosody></voice>`
    : `<voice name="en-US-JennyNeural">${escape(text)}</voice>`)).join("")}</speak>`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
  const key = new URL(`audio/${[...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")}`, location.href).href;
  const cache = await caches.open("audio").catch(() => null);
  const kept = await cache?.match(key);
  if (kept) return kept.blob();
  const response = await azure(`${host("tts")}/cognitiveservices/v1`, {
    method: "POST", body,
    headers: { "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3" },
  });
  const blob = await response.blob();
  await count("azure", "chars", group.reduce((n, [text]) => n + text.length, 0));
  if (cache) {
    await cache.put(key, new Response(blob)).catch(() => {});
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - 800))) await cache.delete(old);
  }
  return blob;
}

async function azureSay(parts, speed, voice, stopped) {
  for (let i = 0; i < parts.length; i += 40) {
    const blob = await azureClip(parts.slice(i, i + 40), speed, voice);
    if (stopped()) return;
    const url = URL.createObjectURL(blob);
    await playUrl(url).finally(() => URL.revokeObjectURL(url));
    if (stopped()) return;
  }
}

// Some browsers list their voices a moment after the page opens.
export const browserVoices = () => new Promise((resolve) => {
  if (!window.speechSynthesis) return resolve([]);
  if (speechSynthesis.getVoices().length) return resolve(speechSynthesis.getVoices());
  const done = () => resolve(speechSynthesis.getVoices());
  speechSynthesis.addEventListener("voiceschanged", done, { once: true });
  setTimeout(done, 2000);
});

export function pickVoice(list, lang) {
  const matching = list.filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith(lang));
  return matching.find((v) => /natural|premium|enhanced/i.test(v.name)) || matching.find((v) => /google/i.test(v.name)) || matching[0];
}

let utterance; // Chrome can drop an utterance nothing refers to
async function browserSay(parts, speed, stopped) {
  const list = await browserVoices(), pt = pickVoice(list, "pt-br"), en = pickVoice(list, "en-us") || pickVoice(list, "en");
  if (!pt) throw new Error("This browser has no Brazilian voice. Open the page in Microsoft Edge, or connect Azure Speech in Settings.");
  // Some browsers cut speech off after about 15 seconds, so nothing longer than 120 characters is sent at once.
  const short = parts.flatMap(([text, lang]) => text.split(/(?<=[.!?…])\s+/).flatMap((s) => s.match(/\S.{0,119}(?=\s|$)|\S{1,120}/g) || []).map((s) => [s, lang]));
  for (const [text, lang] of short) {
    if (stopped()) return;
    await new Promise((resolve, reject) => {
      const u = utterance = new SpeechSynthesisUtterance(text);
      u.voice = lang === "pt" ? pt : en || pt;
      u.lang = u.voice.lang;
      u.rate = lang === "pt" ? speed : 1;
      u.onend = resolve;
      u.onerror = (e) => {
        if (["canceled", "interrupted"].includes(e.error)) resolve();
        else reject(e.error === "not-allowed" ? blocked() : new Error("The voice stopped working. Press Listen to try again."));
      };
      speechSynthesis.speak(u);
    });
  }
}

export const autoSpeed = () => db().settings.speed || (db().learner?.met ? level("listening").speed : MEETING_SPEED);

// Reads [text, language] pairs in order. A failure is returned as a message, never thrown.
export async function say(items, { slower = false } = {}) {
  hush();
  const mine = turn, stopped = () => mine !== turn;
  const parts = items.flatMap(pieces);
  if (!parts.length) return "";
  const speed = Math.max(0.5, autoSpeed() * (slower ? 0.75 : 1));
  onChange(true);
  let problem = "";
  try {
    let done = false;
    if (azureFor("chars")) {
      const voices = azureVoices(), chosen = db().settings.voice;
      try {
        await azureSay(parts, speed, voices.includes(chosen) ? chosen : voices.find((v) => v.includes("Francisca")) || voices[0], stopped);
        done = true;
      } catch (error) {
        if (stopped() || error.message === blocked().message) throw error;
        problem = `${error.message} Using this browser's voice instead.`;
      }
    }
    if (!done) await browserSay(parts, speed, stopped);
  } catch (error) {
    problem = stopped() ? "" : error.message;
  }
  if (!stopped()) onChange(false);
  return problem;
}

/* ---- listening to the learner ---- */

const Recogniser = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = () => Boolean(hearsBoth() || Recogniser);

function wav(samples) {
  const out = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const words = (at, text) => [...text].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  words(0, "RIFF"); out.setUint32(4, 36 + samples.length * 2, true); words(8, "WAVEfmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, 16000, true); out.setUint32(28, 32000, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
  words(36, "data"); out.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return new Blob([out], { type: "audio/wav" });
}

// The part of a recording between two times, in the form both services take. Silence would use up the free time.
async function toWav(blob, from, to) {
  const context = new AudioContext();
  let sound;
  try {
    sound = await context.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw nothing();
  } finally {
    context.close();
  }
  const start = Math.min(from, sound.duration), length = Math.min(to, sound.duration) - start;
  if (length < 0.2) throw nothing();
  const offline = new OfflineAudioContext(1, Math.ceil(length * 16000), 16000);
  const source = offline.createBufferSource();
  source.buffer = sound;
  source.connect(offline.destination);
  source.start(0, start, length);
  return [wav((await offline.startRendering()).getChannelData(0)), length];
}

// Azure drops an "ô" at either end of a word: "ônibus" comes back as "nibus" with a fair score, but "avô" as "av",
// marked wrong or missing even when a Brazilian says it. So words are put right, and one ending in "ô" gets no score.
// Nor does a name from the learner's life, which is often English.
function wordsOf(best, reference) {
  const part = (w, name) => w[name] ?? w.PronunciationAssessment?.[name];
  const bare = (w) => w.toLowerCase().replace(/^ô|ô$/g, ""), target = reference.normalize("NFC").match(/[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*/gu) || [];
  const parts = (text) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2), named = new Set(knownNames().flatMap(parts));
  let at = 0;
  return (best.Words || []).filter((w) => part(w, "ErrorType") !== "Insertion").map((w) => {
    const place = target.findIndex((t, i) => i >= at && bare(t) === bare(w.Word)), word = place < 0 ? w.Word : target[place];
    if (place >= 0) at = place + 1;
    if (/ô$/i.test(word) || parts(word).some((w) => named.has(w))) return { word, score: null, missed: false };
    const missed = part(w, "ErrorType") === "Omission";
    return { word, score: missed ? 0 : Math.round(part(w, "AccuracyScore") ?? 0), missed };
  });
}

// Azure's free tier refuses a second recording while it is still working on the first.
let line = Promise.resolve();
const recognise = (...request) => (line = line.then(() => hearOnce(...request), () => hearOnce(...request)));

// One recording heard in one language. With `reference`, each word is scored against how it should sound, and with
// `strict` also checked for being said at all.
async function hearOnce([audio, seconds], lang, reference, strict) {
  const headers = { "Content-Type": "audio/wav; codecs=audio/pcm; samplerate=16000", Accept: "application/json" };
  if (reference) {
    const settings = JSON.stringify({ ReferenceText: reference, GradingSystem: "HundredMark", Granularity: "Phoneme", Dimension: "Comprehensive", EnableMiscue: strict ? "True" : "False" });
    headers["Pronunciation-Assessment"] = btoa(String.fromCharCode(...new TextEncoder().encode(settings)));
  }
  const response = await azure(`${host("stt")}/speech/recognition/conversation/cognitiveservices/v1?language=${lang === "en" ? "en-US" : "pt-BR"}&format=detailed&profanity=raw`,
    { method: "POST", headers, body: audio });
  await count("azure", "seconds", seconds);
  const list = ((await response.json()).NBest || []).filter((b) => b.Display || b.Lexical);
  return list.length ? list : null;
}

const textOf = (best) => best.Display || best.Lexical;

// Azure hears one language at a time. The expected one goes first, and the other is tried only when Azure is unsure.
// If the expected one cannot be heard at all, that is an error: the other alone would turn Portuguese into odd English.
async function hearEither(audio, expect) {
  const found = [];
  for (const lang of expect === "en" ? ["en", "pt"] : ["pt", "en"]) {
    const list = await recognise(audio, lang).catch((error) => {
      if (!found.length) throw error;
      return null;
    });
    if (!list) continue;
    const sure = list[0].Confidence ?? 0.5, looks = language(textOf(list[0]), "");
    found.push({ lang, list, fit: sure + (looks === lang ? 0.2 : looks ? -0.2 : 0) + (lang === expect ? LISTENING.expected[lang] : 0) });
    if (lang === expect && sure >= LISTENING.sure[lang]) break;
  }
  if (!found.length) throw nothing();
  const [best, other] = found.sort((a, b) => b.fit - a.fit), text = textOf(best.list[0]);
  return {
    text, lang: best.lang,
    maybe: [...new Set([...best.list.slice(1, 4), ...(other ? [other.list[0]] : [])].map(textOf))].filter((t) => t !== text),
  };
}

// ElevenLabs follows both languages in one sentence and keeps the learner's mistakes, so its text is `exact`.
async function hearExactly([audio, seconds], names) {
  const { text = "", words = [] } = await eleven(audio, names);
  await count("eleven", "seconds", seconds * (names ? 1.2 : 1)); // listening for names costs a fifth more
  if (!/[\p{L}\p{N}]/u.test(text)) throw nothing();
  const less = (sure) => words.filter((w) => w.type === "word" && Math.exp(w.logprob ?? 0) < sure);
  return {
    text: text.trim(), lang: language(text), exact: true, unsure: less(LISTENING.doubt_name).length > 0,
    doubts: less(LISTENING.doubt).map((w) => w.text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter(Boolean),
  };
}

// An unusual name comes back as a word that sounds like it, unless ElevenLabs is told the name. Told it every time, it
// sometimes writes "no" for "na", so it is told only when unsure of a word, and believed only if it then hears a name.
async function elevenHear(audio) {
  const heard = await hearExactly(audio), names = knownNames();
  const spaced = (text) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `, hasName = ({ text }) => names.some((n) => spaced(text).includes(spaced(n)));
  if (!heard.unsure || !names.length || hasName(heard)) return heard;
  const again = await hearExactly(audio, names).catch(() => null);
  return again && hasName(again) ? { ...again, maybe: [heard.text] } : heard;
}

const lettersOf = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
async function writeDown(audio, expect) {
  if (!elevenReady()) return hearEither(audio, expect);
  let heard;
  try {
    heard = await elevenHear(audio);
  } catch (error) {
    if (error.nothing || !azureFor("seconds")) throw error;
    return { ...await hearEither(audio, expect), note: `${error.message} Azure is listening instead.` };
  }
  // A second opinion on words that may be misheard. If Azure heard the same, there is no doubt left.
  const other = heard.doubts.length > 0 && azureFor("seconds") && await hearEither(audio, expect).catch(() => null);
  if (!other) return heard;
  if (lettersOf(other.text) === lettersOf(heard.text)) heard.doubts = [];
  else heard.maybe = [...heard.maybe || [], other.text, ...other.maybe];
  return heard;
}

async function hear(audio, { expect, reference }) {
  if (reference && azureFor("seconds")) {
    const best = (await recognise(audio, "pt", reference, true))?.[0];
    if (!best) throw nothing();
    const words = wordsOf(best, reference), judged = words.filter((w) => w.score !== null), heard = { text: textOf(best), lang: "pt" };
    if (!judged.length) return heard; // the tutor compares the words instead
    const score = judged.length < words.length ? judged.reduce((sum, w) => sum + w.score, 0) / judged.length : best.PronScore ?? best.PronunciationAssessment?.PronScore ?? 0;
    return { ...heard, words, score: Math.round(score) };
  }
  const heard = await writeDown(audio, expect);
  // Scoring the sound against that text shows the words that were not clear. English in it would be scored as bad Portuguese.
  const english = heard.text.toLowerCase().split(/[^\p{L}']+/u).filter((w) => ENGLISH.has(w)).length;
  if (!reference && azureFor("seconds") && heard.lang === "pt" && english < 2 && heard.text.split(/\s+/).length >= 3 && audio[1] < LISTENING.longest_scored) {
    const scored = await recognise(audio, "pt", heard.text).catch(() => null);
    if (scored) heard.words = wordsOf(scored[0], heard.text).filter((w) => !w.missed && !ENGLISH.has(w.word.toLowerCase()));
  }
  return heard;
}

const nothing = () => Object.assign(new Error("I didn't catch any words. Try again, a little closer to the microphone."), { nothing: true });
const microphoneError = (error) => new Error(error?.name === "NotFoundError" ? "No microphone was found."
  : "The microphone is blocked. Allow it for this page in your browser, then try again.");

// The microphone stays open during a lesson, so the browser asks once and no first word is lost. Nothing is recorded
// or sent until it is the learner's turn.
let ear = null;
let closings = 0; // so a microphone that was still opening when it was closed does not come on after all
async function openEar() {
  if (ear?.stream.active) {
    await ear.context.resume();
    return ear;
  }
  const before = closings;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    if (closings !== before) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error("closed while opening"); // nobody is waiting for it any more
    }
    const context = new AudioContext(), meter = context.createAnalyser();
    meter.fftSize = 2048;
    context.createMediaStreamSource(stream).connect(meter);
    ear = { stream, context, meter };
  } catch (error) {
    throw microphoneError(error);
  }
  return ear;
}
export function closeEar() {
  closings += 1;
  ear?.stream.getTracks().forEach((t) => t.stop());
  ear?.context.close();
  ear = null;
}

// Tells a voice from the background. Speech has short gaps in it and a fan does not, so the quietest moment of the
// last two seconds shows how loud the background is.
function voiceDetector() {
  const recent = [];
  let loud = 0;
  return (level) => {
    recent.push(level);
    if (recent.length > 40) recent.shift();
    const line = Math.max(0.008, Math.min(...recent) * 3);
    loud = level > line ? loud + 1 : 0;
    return loud >= 3; // about a tenth of a second, so a click is not a voice
  };
}

async function recordStart({ expect, reference, quiet, onVoice, onEnd }) {
  const { stream, meter } = await openEar(), recorder = new MediaRecorder(stream), chunks = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  const stopped = new Promise((resolve) => (recorder.onstop = resolve));
  recorder.start();
  const began = performance.now(), samples = new Float32Array(meter.fftSize), hears = voiceDetector();
  const longest = reference ? LISTENING.longest_scored : LISTENING.longest;
  let first = null, last = 0, watch, end;
  const decided = new Promise((resolve) => (end = (why) => {
    clearInterval(watch);
    if (recorder.state !== "inactive") recorder.stop();
    resolve(why);
  }));
  watch = setInterval(() => {
    meter.getFloatTimeDomainData(samples);
    const at = (performance.now() - began) / 1000;
    if (hears(Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length))) {
      if (first === null) onVoice();
      first ??= at;
      last = at;
    }
    if (first === null ? at > LISTENING.idle : at - last > quiet || at - first > longest) end(first === null ? "idle" : "done");
  }, 50);
  const heard = decided.then(async (why) => {
    await stopped;
    if (why !== "done") return null;
    onEnd();
    // Stopped by hand before any voice was noticed: send all of it, since it may have been a quiet one.
    const [from, to] = first === null ? [0, longest] : [Math.max(0, first - 0.5), last + 0.4];
    return hear(await toWav(new Blob(chunks, { type: recorder.mimeType }), from, to), { expect, reference });
  });
  return { heard, stop: () => end("done"), cancel: () => end("cancel") };
}

// The browser's recogniser ends a "sentence" at every pause, so its full stops and capitals mean nothing.
const joinPieces = (list) => (list.length < 2 ? list.join("") : list.map((t, i) => {
  const piece = t.replace(/[.?!…]+$/, "");
  return i && !/^I\b/.test(piece) ? piece[0].toLowerCase() + piece.slice(1) : piece;
}).join(" "));

async function browserStart({ expect, quiet, onVoice, onEnd }) {
  const r = new Recogniser();
  Object.assign(r, { lang: expect === "en" ? "en-US" : "pt-BR", continuous: !/Android/i.test(navigator.userAgent), interimResults: true });
  let pieces = [], problem, timer, canceled = false;
  const wait = (seconds) => {
    clearTimeout(timer);
    timer = setTimeout(() => r.stop(), seconds * 1000);
  };
  r.onresult = (e) => {
    if (!pieces.length) onVoice();
    pieces = [...e.results].map((result) => result[0].transcript.trim()).filter(Boolean);
    wait(quiet);
  };
  r.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") problem = microphoneError();
    else if (e.error === "audio-capture") problem = microphoneError({ name: "NotFoundError" });
    else if (e.error === "network") problem = new Error("This browser's speech recognition is not available. Open the page in Microsoft Edge, or connect ElevenLabs in Settings.");
  };
  const ended = new Promise((resolve) => (r.onend = resolve));
  r.start();
  wait(LISTENING.idle);
  const heard = ended.then(() => {
    clearTimeout(timer);
    if (canceled) return null;
    onEnd();
    if (problem) throw problem;
    return pieces.length ? { text: joinPieces(pieces), lang: expect } : null;
  });
  return { heard, stop: () => r.stop(), cancel: () => { canceled = true; r.abort(); } };
}

// With either service the learner can answer in both languages without saying which.
export const hearsBoth = () => elevenReady() || azureFor("seconds");

// Listens for one turn, which ends when the learner has been quiet for `quiet` seconds. `heard` gives { text, lang },
// and may add `words` with scores (null when a word cannot be judged), `maybe` with other readings, `exact` when mistakes
// were kept as said, `doubts` with words that may be misheard, and a `note` for the learner. It gives null when nobody spoke.
export async function startListening({ expect = "pt", reference = "", quiet = LISTENING.quiet, onVoice = () => {}, onEnd = () => {} } = {}) {
  hush();
  if (hearsBoth()) return recordStart({ expect, reference, quiet, onVoice, onEnd });
  if (Recogniser) return browserStart({ expect: reference ? "pt" : expect, quiet, onVoice, onEnd });
  throw new Error("This browser cannot turn speech into text. Open the page in Microsoft Edge, or connect ElevenLabs in Settings.");
}
