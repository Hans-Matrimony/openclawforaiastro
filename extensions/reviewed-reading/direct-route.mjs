import { createReadingHandler } from "./direct-http.mjs";
import { directAnswer } from "./direct/agent.mjs";
import { formatDisplayReply } from "./direct/format-reply.mjs";
import { focusedReadingEnabled } from "./direct/pilot-coherent-reading.mjs";
import { directReleaseEnabled } from "./direct/release.mjs";

export const directEnabled = directReleaseEnabled;

// Fixed internal categories only. Never log arbitrary exception text, tool
// arguments, provider bodies, request contents or personal identifiers.
export function directFailureCategory(error) {
  if (["AbortError", "TimeoutError"].includes(error?.name)) {
    return "generation_timeout";
  }
  if (error?.code === "open_calculation_failed") {
    const category = {
      "Open calculation factual review failed": "conversation_review_failed",
      "Open calculation model-call limit": "model_call_limit",
      "Open calculation tool-call limit": "tool_call_limit",
      "Open calculation needs more evidence than the turn budget permits": "tool_loop_limit",
      "Incomplete open calculation response": "model_reply_incomplete",
      "Incomplete open calculation review": "model_reply_incomplete",
      "Empty open calculation answer": "model_reply_missing",
    }[error?.message];
    return typeof category === "string" ? category : "open_calculation_failed";
  }
  if (error?.code === "reading_review_failed") {
    return "reading_review_failed";
  }
  if (error?.code === "conversation_review_failed") {
    return "conversation_review_failed";
  }
  if (/^model_http_[45][0-9]{2}$/.test(error?.code ?? "")) {
    return error.code;
  }
  const category = {
    "Direct context too large": "context_too_large",
    "Direct response too large": "model_response_too_large",
    "Missing direct reply": "model_reply_missing",
    "Incomplete direct reply": "model_reply_incomplete",
    "Direct call budget exhausted": "model_call_limit",
    "Direct tool loop did not converge": "tool_loop_limit",
    "Too many tool calls": "tool_call_limit",
    "Tool arguments must be an object": "invalid_tool_arguments",
    "Personal reading requires a successful chart tool": "chart_evidence_missing",
    "Timing reading requires the period schedule": "period_evidence_missing",
  }[error?.message];
  return typeof category === "string" ? category : "generation_failed";
}

export function validateDirectInput(value) {
  if (
    !value ||
    Array.isArray(value) ||
    Object.keys(value).some(
      (k) =>
        ![
          "user_id",
          "query",
          "history",
          "birth",
          "language",
          "input_mode",
          "user_gender",
          "user_name",
          "reply_surface",
          "quota_context",
          "reply_to",
          "profile_update_status",
        ].includes(k),
    ) ||
    typeof value.user_id !== "string" ||
    !/^[A-Za-z0-9+:_-]{1,128}$/.test(value.user_id) ||
    typeof value.query !== "string" ||
    !value.query.trim() ||
    value.query.length > 4000 ||
    (value.input_mode !== undefined && !["text", "audio"].includes(value.input_mode)) ||
    !Array.isArray(value.history) ||
    value.history.length > 20 ||
    value.history.some(
      (t) =>
        !t ||
        !["user", "assistant"].includes(t.role) ||
        typeof t.text !== "string" ||
        t.text.length > 8000 ||
        Object.keys(t).some((k) => !["role", "text"].includes(k)),
    ) ||
    (value.user_gender !== undefined &&
      !["male", "female", "unknown"].includes(value.user_gender)) ||
    (value.reply_surface !== undefined &&
      !["whatsapp", "app", "web", "voice"].includes(value.reply_surface)) ||
    (value.user_name !== undefined &&
      (typeof value.user_name !== "string" ||
        value.user_name.length > 80 ||
        !/^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u.test(value.user_name))) ||
    (value.quota_context !== undefined &&
      (typeof value.quota_context !== "string" || value.quota_context.length > 2048)) ||
    (value.profile_update_status !== undefined &&
      !["saved", "needs_confirmation", "invalid", "unavailable"].includes(
        value.profile_update_status,
      )) ||
    (value.reply_to !== undefined &&
      (!value.reply_to ||
        typeof value.reply_to !== "object" ||
        Array.isArray(value.reply_to) ||
        Object.keys(value.reply_to).some((k) => !["role", "text"].includes(k)) ||
        !["user", "assistant"].includes(value.reply_to.role) ||
        typeof value.reply_to.text !== "string" ||
        value.reply_to.text.length > 1200)) ||
    typeof value.language !== "string" ||
    value.language.length > 32
  ) {
    throw new Error("Invalid direct request");
  }
  if (
    value.birth != null &&
    (typeof value.birth !== "object" ||
      Array.isArray(value.birth) ||
      Object.keys(value.birth).some((k) => !["date", "time", "location_name"].includes(k)) ||
      Object.values(value.birth).some((v) => typeof v !== "string" || v.length > 160))
  ) {
    throw new Error("Invalid direct birth context");
  }
  return value;
}

export function createDirectHandler(
  calculate = directAnswer,
  { env = process.env, ...options } = {},
) {
  const handler = createReadingHandler(
    async (value, requestOptions) => {
      try {
        const result = await calculate(value, { env, signal: requestOptions?.signal });
        if (result?.answer_response_flow === "open_calculation") {
          return result;
        }
        // Focused replies are reviewed in their final display form. The legacy
        // formatter removes evidence words (e.g. retrograde) and punctuation, so
        // running it after review can change both meaning and grammar.
        if (
          focusedReadingEnabled(env, value) &&
          (["pilot_coherent_reading", "pilot_paired_timing", "pilot_planned_reading"].includes(
            result?.answer_response_flow,
          ) ||
            ["conversation", "advice", "clarification"].includes(result?.answer_conversation_route))
        ) {
          return result;
        }
        return typeof result?.reply === "string"
          ? { ...result, reply: formatDisplayReply(result.reply) }
          : result;
      } catch (error) {
        // Fixed operational categories only; no user data or upstream response bodies.
        const code = directFailureCategory(error);
        console.warn("[direct-answer] " + code);
        throw error;
      }
    },
    {
      // Short authenticated bursts wait before generation; sustained overload
      // remains bounded and never triggers a replay of accepted model work.
      maxQueued: 16,
      ...options,
      validate: (value) => {
        validateDirectInput(value);
        if (!directEnabled(env, value.user_id)) {
          throw new Error("Caller outside pilot");
        }
        return value;
      },
      maxBody: 196608,
      failureStatus: 503,
      failureCode: "direct_answer_unavailable",
      failureCategory: directFailureCategory,
    },
  );
  return (req, res) => {
    if (!directEnabled(env)) {
      res.writeHead(404, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ error: "not_found" }));
      return;
    }
    // A no-generation invalid-input probe can confirm the running formatter.
    res.setHeader(
      "X-Astrofriend-Reply-Format",
      formatDisplayReply("house-7 ka score sirf kamzor hai, jo bahut kam hai.") ===
        "7ve ghar ki majbooti ka sanket bahut kamzor hai."
        ? "house-strength-v3"
        : "legacy",
    );
    return handler(req, res);
  };
}
