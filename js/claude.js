// Calls to Claude: always inside the spending caps, with every cost logged.
import { API, TASKS } from "./config.js";
import { add, db, now, save, today } from "./store.js";

export const hasKey = () => Boolean(localStorage.getItem("api_key"));

// Accepts the key alone or the whole line copied from .env.
export function setKey(text) {
  const key = text.trim().replace(/^ANTHROPIC_API_KEY\s*=\s*/, "").replace(/^["']|["']$/g, "").trim();
  if (key && !/^sk-ant-[\w-]+$/.test(key)) throw new Error("That does not look like a Claude API key. It starts with sk-ant-.");
  if (key) localStorage.setItem("api_key", key);
  else localStorage.removeItem("api_key");
}

export function spend() {
  const day = today(), sum = (rows) => rows.reduce((total, r) => total + r.cost, 0);
  return {
    today: sum(db().usage.filter((r) => r.date === day)),
    month: sum(db().usage.filter((r) => r.date.startsWith(day.slice(0, 7)))),
  };
}

const costOf = (price, input, write, read, output) =>
  (input * price.input + write * price.cache_write + read * price.cache_read + output * price.output) / 1e6;

let reserved = 0; // the most that requests still running could cost, so two at once cannot pass a cap on the same money

function checkCaps(body, price) {
  // About 2.5 characters a token overestimates Portuguese and English; 500 covers overhead.
  const tokens = Math.floor(JSON.stringify([body.system, body.messages, body.output_config]).length / 2.5) + 500;
  const worst = costOf(price, 0, tokens, 0, body.max_tokens);
  const spent = spend(), { daily, monthly } = db().settings;
  for (const [label, used, cap] of [["daily", spent.today, daily], ["monthly", spent.month, monthly]]) {
    if (used + reserved + worst > cap) {
      throw new Error(`Your ${label} limit of $${cap.toFixed(2)} stopped this. You have used $${used.toFixed(2)}, ` +
        `and it could have cost up to $${worst.toFixed(2)}. You can change the limit in Settings.`);
    }
  }
  return worst;
}

const log = (task, u, cost) => save((d) => add(d, "usage", { date: today(), created_at: now(), task, ...u, cost }));

async function send(body, onTimeout) {
  for (let retries = API.retries; ; retries--) {
    let response;
    try {
      response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        signal: AbortSignal.timeout(API.timeout_seconds * 1000),
        headers: {
          "content-type": "application/json", "x-api-key": localStorage.getItem("api_key"), "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true", // the key is the learner's own and stays in this browser
        },
        body: JSON.stringify(body),
      });
      if (response.ok) return await response.json();
    } catch (error) {
      if (error.name === "TimeoutError") {
        await onTimeout(); // the reply may still be billed
        throw new Error("Claude took too long to answer. Please try again.");
      }
      throw new Error("Could not reach Claude. Check your internet connection.");
    }
    if (retries > 0 && (response.status === 429 || response.status >= 500)) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      continue;
    }
    const detail = (await response.json().catch(() => ({}))).error?.message || "no details";
    if (response.status === 401) throw new Error("Claude rejected the API key. Check it in Settings.");
    if (response.status === 402 || /credit balance/i.test(detail)) {
      throw new Error("Your Claude API account is out of credit. You can add some at platform.claude.com.");
    }
    if (response.status === 429) throw new Error("Claude is limiting requests right now. Wait a minute and try again.");
    throw new Error(`Claude returned an error (${response.status}): ${detail}`);
  }
}

// `system` is a list of texts, steadiest first; each is cached. `messages` is a string or a list of turns.
export async function ask(task, { system, messages, schema }) {
  if (!hasKey()) throw new Error("Add your Claude API key in Settings first.");
  const { model, effort, max_tokens, ...price } = TASKS[task];
  const cache_control = { type: "ephemeral" };
  if (typeof messages === "string") messages = [{ role: "user", content: messages }];
  else messages = messages.map((m, i) => (i < messages.length - 1 ? m : { ...m, content: [{ type: "text", text: m.content, cache_control }] }));
  const body = {
    model, max_tokens, messages,
    system: system.map((text) => ({ type: "text", text, cache_control })),
    output_config: { effort, format: { type: "json_schema", schema } },
  };
  const worst = checkCaps(body, price);
  let response;
  reserved += worst;
  try {
    response = await send(body, () => log(task, { tokens_in: 0, tokens_out: 0, cache_read: 0 }, worst));
    const u = response.usage, write = u.cache_creation_input_tokens || 0, read = u.cache_read_input_tokens || 0;
    await log(task, { tokens_in: u.input_tokens + write + read, tokens_out: u.output_tokens, cache_read: read },
      costOf(price, u.input_tokens, write, read, u.output_tokens));
  } finally {
    reserved -= worst;
  }
  if (response.stop_reason === "refusal") throw new Error("Claude declined to answer that. Try putting it another way.");
  if (response.stop_reason !== "end_turn") throw new Error("Claude's answer was cut short. Please try again.");
  try {
    return JSON.parse(response.content.findLast((b) => b.type === "text").text);
  } catch {
    throw new Error("Claude's answer could not be read. Please try again.");
  }
}
