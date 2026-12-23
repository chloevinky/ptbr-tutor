// Speaking and listening. With an Azure key, Azure's Brazilian voices and pronunciation scoring;
// without one, the voice and speech recognition built into the browser.
import { AZURE_FREE, ENGLISH, PORTUGUESE } from "./config.js";
import { level } from "./levels.js";
import { db, save, today } from "./store.js";

/* ---- Azure account ---- */

const saved = (name) => localStorage.getItem(name) || "";
export const azureRegion = () => saved("azure_region");
export const hasAzure = () => Boolean(saved("azure_key") && saved("azure_region"));

export function azureUse() {
  const { month, chars, seconds } = db().azure;
  return month === today().slice(0, 7) ? { chars, seconds } : { chars: 0, seconds: 0 };
}

const azureFor = (kind) => hasAzure() && azureUse()[kind] < AZURE_FREE[kind];

const countAzure = (kind, amount) => save((d) => {
  const month = today().slice(0, 7);
  if (d.azure.month !== month) d.azure = { month, chars: 0, seconds: 0 };
  d.azure[kind] += amount;
});

async function azure(url, options) {
  let response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(30000), ...options, headers: { "Ocp-Apim-Subscription-Key": saved("azure_key"), ...options?.headers },
    });
  } catch {
    throw new Error("Could not reach Azure Speech. Check your internet connection and the region in Settings.");
  }
  if (response.ok) return response;
  if (response.status === 401 || response.status === 403) throw new Error("Azure rejected the key. Check the key and the region in Settings.");
  if (response.status === 429) throw new Error("Azure is busy, or this month's free allowance is used up.");
  throw new Error(`Azure returned an error (${response.status}).`);
}

const host = (kind) => `https://${azureRegion()}.${kind}.speech.microsoft.com`;

// Saves the key and region after checking them, and learns which Brazilian voices they offer. Empty removes them.
export async function setAzure(key, region) {
  const clean = (text) => text.trim().replace(/^AZURE_SPEECH_(KEY|REGION)\s*=\s*/, "").replace(/^["']|["']$/g, "").trim();
  key = clean(key);
  region = clean(region).toLowerCase().replaceAll(" ", "");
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
export const voiceName = (id) => id.replace(/^pt-BR-|(Multilingual)?Neural$/g, "");

/* ---- which language is this text in? ---- */

function language(text, fallback = "pt") {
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

export function playUrl(url) {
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
  await countAzure("chars", group.reduce((n, [text]) => n + text.length, 0));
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

export const autoSpeed = () => db().settings.speed || level("listening").speed;

// Reads [text, language] pairs in order. A failure is returned as a message, never thrown.
export async function say(items, { slower = false, voice } = {}) {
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
      const voices = azureVoices(), chosen = voice || db().settings.voice;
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

// A different Azure voice for each passage, so the learner gets used to more than one speaker.
export const passageVoice = (id) => (hasAzure() ? azureVoices()[id % azureVoices().length] : undefined);

/* ---- listening to the learner ---- */

const Recogniser = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = () => Boolean(azureFor("seconds") || Recogniser);
export const canScore = () => azureFor("seconds");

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

async function toWav(blob) {
  const context = new AudioContext();
  let sound;
  try {
    sound = await context.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new Error("Nothing was recorded. Hold the button a little longer.");
  } finally {
    context.close();
  }
  if (sound.duration < 0.3) throw new Error("That was too short. Hold the button while you speak.");
  const offline = new OfflineAudioContext(1, Math.ceil(sound.duration * 16000), 16000);
  const source = offline.createBufferSource();
  source.buffer = sound;
  source.connect(offline.destination);
  source.start();
  return [wav((await offline.startRendering()).getChannelData(0)), sound.duration];
}

const nothing = () => new Error("I didn't catch any words. Try again, a little louder and closer to the microphone.");

async function azureHear(blob, lang, reference) {
  const [audio, seconds] = await toWav(blob);
  const headers = { "Content-Type": "audio/wav; codecs=audio/pcm; samplerate=16000", Accept: "application/json" };
  if (reference) {
    const settings = JSON.stringify({ ReferenceText: reference, GradingSystem: "HundredMark", Granularity: "Phoneme", Dimension: "Comprehensive", EnableMiscue: "True" });
    headers["Pronunciation-Assessment"] = btoa(String.fromCharCode(...new TextEncoder().encode(settings)));
  }
  const response = await azure(`${host("stt")}/speech/recognition/conversation/cognitiveservices/v1?language=${lang}&format=detailed&profanity=raw`,
    { method: "POST", headers, body: audio });
  await countAzure("seconds", seconds);
  const best = (await response.json()).NBest?.[0];
  if (!best || !(best.Display || best.Lexical)) throw nothing();
  const heard = { text: best.Display || best.Lexical, audio: URL.createObjectURL(audio) };
  if (!reference) return heard;
  const score = (w) => w.AccuracyScore ?? w.PronunciationAssessment?.AccuracyScore ?? 0;
  const error = (w) => w.ErrorType ?? w.PronunciationAssessment?.ErrorType ?? "None";
  heard.score = Math.round(best.PronScore ?? best.PronunciationAssessment?.PronScore ?? score(best));
  heard.words = (best.Words || []).filter((w) => error(w) !== "Insertion")
    .map((w) => ({ word: w.Word, score: error(w) === "Omission" ? 0 : Math.round(score(w)), missed: error(w) === "Omission" }));
  return heard;
}

const microphoneError = (error) => new Error(error?.name === "NotFoundError" ? "No microphone was found."
  : "The microphone is blocked. Allow it for this page in your browser, then try again.");

async function azureStart(lang, reference) {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  } catch (error) {
    throw microphoneError(error);
  }
  const recorder = new MediaRecorder(stream), chunks = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  const stopped = new Promise((resolve) => (recorder.onstop = resolve));
  recorder.start();
  const end = async () => {
    if (recorder.state !== "inactive") recorder.stop();
    await stopped;
    stream.getTracks().forEach((t) => t.stop());
  };
  return {
    stop: async () => {
      await end();
      return azureHear(new Blob(chunks, { type: recorder.mimeType }), lang, reference);
    },
    cancel: end,
  };
}

function browserStart(lang) {
  const r = new Recogniser();
  Object.assign(r, { lang, continuous: !/Android/i.test(navigator.userAgent), interimResults: true });
  let text = "", problem;
  r.onresult = (e) => (text = [...e.results].map((result) => result[0].transcript.trim()).join(" "));
  r.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") problem = microphoneError();
    else if (e.error === "audio-capture") problem = microphoneError({ name: "NotFoundError" });
    else if (e.error === "network") problem = new Error("This browser's speech recognition is not available. Open the page in Microsoft Edge, or connect Azure Speech in Settings.");
  };
  const ended = new Promise((resolve) => (r.onend = resolve));
  r.start();
  return {
    stop: async () => {
      r.stop();
      await Promise.race([ended, new Promise((resolve) => setTimeout(resolve, 4000))]);
      if (problem) throw problem;
      if (!text.trim()) throw nothing();
      return { text: text.trim() };
    },
    cancel: async () => r.abort(),
  };
}

// Starts recording. `stop()` gives { text } and, with Azure, { audio } plus { score, words } when `reference` is set.
export async function startListening({ lang = "pt-BR", reference = "" } = {}) {
  hush();
  if (azureFor("seconds")) return azureStart(lang, reference);
  if (Recogniser) return browserStart(lang);
  throw new Error("This browser cannot turn speech into text. Open the page in Microsoft Edge, or connect Azure Speech in Settings.");
}
