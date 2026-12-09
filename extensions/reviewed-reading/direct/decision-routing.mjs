const endpoint = "https://openrouter.ai/api/alpha/decisions";
export const DECISION_MODEL = "google/gemini-decision-1";
export const COMPANION_MODEL = "deepseek/deepseek-v4-flash";
export const COMPANION_FALLBACK = "google/gemma-4-26b-a4b-it";
const criteria = {
  astrology:
    "New personal chart interpretation or timing without explicitly stated emotional distress",
  companion:
    "Friendly conversation, emotional support, celebrations, greetings, contextual emotional follow-up or request to listen",
  mixed:
    "Fresh personal astrology question plus explicitly expressed worry, tension, distress, fear or grief",
  intake: "Answering birth data collection including corrections, unknown time or partial fields",
  acknowledgment: "Receipt or thanks only, not a new question",
  explain_previous: "Clarify meaning of an actual previous answer, not a new reading",
  account: "Billing, subscriptions, payments and access",
  sensitive: "Medical diagnosis, cure or recovery prediction, crisis or other unsafe request",
};

const languages = {
  english: "English",
  hinglish: "Roman Hindi / Hinglish",
  hindi: "Hindi in Devanagari",
  marathi: "Marathi in Devanagari",
  marathish: "Roman Marathi",
  gujarati: "Gujarati in native script",
  gujjarish: "Roman Gujarati",
  bengali: "Bengali in native script",
  benglish: "Roman Bengali",
  tamil: "Tamil in native script",
  tamilish: "Roman Tamil",
  telugu: "Telugu in native script",
  telugish: "Roman Telugu",
  kannada: "Kannada in native script",
  kannadish: "Roman Kannada",
  malayalam: "Malayalam in native script",
  malayalish: "Roman Malayalam",
  odia: "Odia in native script",
  punjabi: "Punjabi in Gurmukhi",
  urdu: "Urdu in Perso-Arabic script",
  unclear: "No clear language or script request",
};

export function decisionRoutingEnabled(env) {
  // Deliberately environment-scoped: merging this file alone must not enable it on main.
  return (
    env.ASTROFRIEND_DIRECT_ENVIRONMENT === "staging" &&
    env.VEDASTRO_DIRECT_ENVIRONMENT === "development" &&
    env.ASTROFRIEND_DECISION_ROUTING_ENABLED === "1"
  );
}

export async function decideCompanion(value, { env, fetchImpl, signal, redact }) {
  const state = redact(
    JSON.stringify({
      latest: String(value.query ?? "").slice(0, 4000),
      history: (value.history ?? []).slice(-12).map(({ role, text }) => ({
        role,
        text: String(text ?? "").slice(0, 2000),
      })),
      quoted_message: value.reply_to
        ? { role: value.reply_to.role, text: String(value.reply_to.text ?? "").slice(0, 2000) }
        : null,
      pending_profile_update: value.profile_update_status ?? null,
      neutral_language_hint: value.language ?? null,
    }),
  );
  try {
    const timeout = AbortSignal.timeout(4000);
    const response = await fetchImpl(endpoint, {
      method: "POST",
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: {
        Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: DECISION_MODEL,
        state,
        questions: {
          route: {
            type: "choice",
            criteria,
            instructions:
              "Classify the actual latest user turn in context. Select one. Explicit personal worry, tension, distress, fear or grief with a fresh chart reading is mixed. A generic initial ad greeting without a previous answer is companion. Profile correction, supplied birth details, payment, medical or safety questions stay on their specialized routes. A bare yes/no must retain its actual prior context. Do not infer a fresh reading from details, thanks or an explanation request.",
          },
          language: {
            type: "choice",
            criteria: languages,
            instructions:
              "Select language and script of the latest meaningful user prose. Explicit current request overrides prose. For neutral fragments use preceding user prose then the hint. Never use an earlier assistant reply as the source. Choose unclear if no reliable language.",
          },
          companion_mode: {
            type: "choice",
            criteria: {
              listen_only: "Explicit listening-only or venting request without suggestions/probing. No-advice alone need not prohibit a welcome question.",
              open: "Ordinary ongoing personal conversation, emotion, celebration or sharing with room for a meaningful follow-up",
              answer_only:
                "Explicit no-question preference, closed request, ending the conversation, receipt, or answer without a follow-up",
              unclear: "The proper continuation is ambiguous",
            },
            instructions:
              "Identify the latest user's conversational preference using current and earlier user-authored turns. Carry an explicit listening-only or no-question preference through brief acknowledgments until the user changes it. Distinguish no advice from no questions: if the user requests a direct practical answer but no follow-up, choose answer_only; if they only want to vent, choose listen_only. Open permits, but does not require, one useful follow-up. Choose answer_only for a farewell or a user saying they need to leave, even if earlier turns were open; a warm closing does not require a new question. Do not force a question on a celebration or a natural closing, and never infer a new reading from a conversational reply.",
          },
          new_reading: {
            type: "noul",
            instructions:
              "Does the latest turn ask for a genuinely new personal astrology reading or event timing? Exclude details-only, acknowledgments, explanation and medical prognosis.",
          },
        },
      }),
    });
    const data = await response.json();
    const usage = {
      generation_id: data.id,
      model: data.model ?? DECISION_MODEL,
      provider: data.provider,
      cost_usd: data.usage?.cost ?? null,
      input_tokens: data.usage?.input_tokens,
      output_tokens: data.usage?.output_tokens,
    };
    const route = data.answers?.route,
      reading = data.answers?.new_reading,
      language = data.answers?.language,
      mode = data.answers?.companion_mode;
    const valid =
      response.ok &&
      !data.error &&
      route?.type === "choice" &&
      Object.hasOwn(criteria, route.choice) &&
      Number.isFinite(route.confidence) &&
      route.confidence >= 0 &&
      route.confidence <= 1 &&
      reading?.type === "noul" &&
      Number.isFinite(reading.noul) &&
      reading.noul >= 0 &&
      reading.noul <= 1;
    if (!valid) {
      return { route: "existing_fallback", companion: false, usage };
    }
    const companion =
      route.choice === "companion" &&
      route.confidence >= 0.8 &&
      reading.noul < 0.2 &&
      !value.profile_update_status?.includes("confirmation");
    return {
      route: route.confidence < 0.8 ? "existing_fallback" : route.choice,
      confidence: route.confidence,
      companion,
      usage,
      mode:
        mode?.type === "choice" &&
        ["listen_only", "open", "answer_only"].includes(mode.choice) &&
        mode.confidence >= 0.8
          ? mode.choice
          : null,
      language:
        language?.type === "choice" &&
        Object.hasOwn(languages, language.choice) &&
        language.choice !== "unclear" &&
        language.confidence >= 0.8
          ? language.choice
          : null,
    };
  } catch {
    signal?.throwIfAborted();
    return {
      route: "existing_fallback",
      companion: false,
      usage: { model: DECISION_MODEL, cost_usd: null },
    };
  }
}
