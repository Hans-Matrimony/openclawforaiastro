import { createReadingHandler } from "./direct-http.mjs";

const limits = {
  classification: { tokens: 64, timeout: 8000 },
  extraction: { tokens: 900, timeout: 12000 },
  enforcement: { tokens: 600, timeout: 12000 },
  support: { tokens: 900, timeout: 25000 },
  preview: { tokens: 1000, timeout: 25000 },
  nudge: { tokens: 200, timeout: 12000 },
};
const allowedRoles = new Set(["system", "user", "assistant"]);

function validate(value, limit) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !["model", "messages", "max_tokens", "temperature"].includes(key)) ||
      !Array.isArray(value.messages) || value.messages.length < 1 || value.messages.length > 16 ||
      value.messages.some(message => !message || Object.keys(message).length !== 2 ||
        !allowedRoles.has(message.role) || typeof message.content !== "string" || !message.content.trim()) ||
      !Number.isInteger(value.max_tokens) || value.max_tokens < 1 || value.max_tokens > limit.tokens ||
      !Number.isFinite(value.temperature) || value.temperature < 0 || value.temperature > 1) {
    throw new Error("Invalid auxiliary completion");
  }
  return { messages: value.messages, max_tokens: value.max_tokens, temperature: value.temperature };
}

async function complete(value, task, limit, { env, fetchImpl, signal }) {
  const model = env[`ASTROFRIEND_AUXILIARY_${task.toUpperCase()}_MODEL`] ||
    env.ASTROFRIEND_CONVERSATION_MODEL || env.VEDASTRO_DIRECT_MODEL;
  if (!model || !env.OPENROUTER_API_KEY) throw new Error("Auxiliary completion unavailable");
  const response = await fetchImpl("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST", redirect: "error",
    headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
    signal: AbortSignal.any([signal, AbortSignal.timeout(limit.timeout)]),
    body: JSON.stringify({ ...value, model, stream: false }),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error("Auxiliary completion unavailable");
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > 65536) throw new Error("Auxiliary completion too large");
    chunks.push(Buffer.from(chunk));
  }
  const { choices, usage } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const choice = choices?.[0];
  const content = choice?.message?.content;
  if (choice?.finish_reason !== "stop" || choice.message?.tool_calls?.length ||
      typeof content !== "string" || !content.trim()) throw new Error("Incomplete auxiliary completion");
  return {
    choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }],
    ...(Number.isFinite(usage?.cost) && usage.cost >= 0 ? { usage: { cost: usage.cost } } : {}),
  };
}

export function createAuxiliaryRoutes({ env = process.env, fetchImpl = fetch } = {}) {
  const concurrency = { active: 0 };
  return Object.fromEntries(Object.entries(limits).map(([task, limit]) => [
    `/astrofriend/completion/${task}`,
    createReadingHandler((value, { signal }) => complete(value, task, limit, { env, fetchImpl, signal }), {
      validate: value => validate(value, limit), concurrency, maxBody: 65536, maxActive: 4,
      failureStatus: 503, failureCode: "auxiliary_completion_unavailable",
    }),
  ]));
}
