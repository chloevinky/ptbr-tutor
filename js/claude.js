// Calls to Claude: one at a time, inside the spending caps, with every cost logged.
import { API, MODEL, PRICE, TASKS } from "./config.js";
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

const costOf = (input, write, read, output, searches = 0) =>
  (input * PRICE.input + write * PRICE.cache_write + read * PRICE.cache_read + output * PRICE.output) / 1e6 + searches * PRICE.search;

function checkCaps(body, search) {
  // About 2.5 characters a token overestimates Portuguese and English; 500 covers overhead.
  const tokens = Math.floor(JSON.stringify([body.system, body.messages, body.output_config]).length / 2.5) + 500 + (search ? API.search_tokens : 0);
  const worst = costOf(0, tokens, 0, body.max_tokens, search ? API.searches : 0);
  const spent = spend(), { daily, monthly } = db().settings;
  for (const [label, used, cap] of [["daily", spent.today, daily], ["monthly", spent.month, monthly]]) {
    if (used + worst > cap) {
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

// One call at a time, so two requests cannot both pass the cap check on the same money.
let queue = Promise.resolve();
export function ask(...args) {
  const result = queue.then(() => askNow(...args));
  queue = result.catch(() => {});
  return result;
}

// `system` is a list of texts, steadiest first; each is cached. `messages` is a string or a list of turns.
async function askNow(task, { system, messages, schema, search = false }) {
  if (!hasKey()) throw new Error("Add your Claude API key in Settings first.");
  const { effort, max_tokens } = TASKS[task];
  const cache_control = { type: "ephemeral" };
  if (typeof messages === "string") messages = [{ role: "user", content: messages }];
  else messages = messages.map((m, i) => (i < messages.length - 1 ? m : { ...m, content: [{ type: "text", text: m.content, cache_control }] }));
  const body = {
    model: MODEL, max_tokens, messages,
    system: system.map((text) => ({ type: "text", text, cache_control })),
    output_config: { effort, format: { type: "json_schema", schema } },
  };
  if (search) {
    body.tools = [{
      type: "web_search_20260318", name: "web_search", max_uses: API.searches, response_inclusion: "excluded",
      user_location: { type: "approximate", country: "BR", timezone: "America/Sao_Paulo" },
    }];
  }
  let response;
  for (let part = 0; part < 4; part++) {
    const worst = checkCaps(body, search);
    response = await send(body, () => log(task, { tokens_in: 0, tokens_out: 0, cache_read: 0 }, worst));
    const u = response.usage, write = u.cache_creation_input_tokens || 0, read = u.cache_read_input_tokens || 0;
    await log(task, { tokens_in: u.input_tokens + write + read, tokens_out: u.output_tokens, cache_read: read },
      costOf(u.input_tokens, write, read, u.output_tokens, u.server_tool_use?.web_search_requests));
    if (response.stop_reason !== "pause_turn") break;
    body.messages = [...body.messages, { role: "assistant", content: response.content }]; // a long search carries on
  }
  if (response.stop_reason === "refusal") throw new Error("Claude declined to answer that. Try putting it another way.");
  if (response.stop_reason !== "end_turn") throw new Error("Claude's answer was cut short. Please try again.");
  try {
    return JSON.parse(response.content.findLast((b) => b.type === "text").text);
  } catch {
    throw new Error("Claude's answer could not be read. Please try again.");
  }
}
