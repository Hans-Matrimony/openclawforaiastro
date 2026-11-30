const capabilities = [
  "natal_outlook",
  "chart_factors",
  "event_timing",
  "current_transits",
  "matching",
  "profile_recall",
  "previous_reply",
  "conversation",
  "unavailable",
];
const events = ["none", "purchase", "sale", "construction", "loan"];
const responseModes = ["open", "answer_only", "artifact", "listen"];
const readingCapabilities = new Set([
  "natal_outlook",
  "chart_factors",
  "event_timing",
  "current_transits",
  "matching",
]);
const timedTopics = new Set(["marriage", "relationship", "career", "money", "property", "vehicle"]);
const natalTopics = new Set([
  "overview",
  "marriage",
  "relationship",
  "career",
  "money",
  "education",
  "abroad",
  "property",
  "vehicle",
]);

export function requestPlanSchema(topics, subjects) {
  const choice = (values) => ({ type: "string", enum: values });
  return {
    type: "object",
    additionalProperties: false,
    required: ["context_mode", "response_mode", "parts"],
    properties: {
      context_mode: choice(["new_question", "follow_up", "correction", "mixed"]),
      response_mode: choice(responseModes),
      parts: {
        type: "array",
        minItems: 1,
        maxItems: 4,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["id", "question", "topic", "subject", "capability", "event"],
          properties: {
            id: { type: "string" },
            question: { type: "string" },
            topic: choice(topics),
            subject: choice(subjects),
            capability: choice(capabilities),
            event: choice(events),
          },
        },
      },
    },
  };
}

export function parseRequestPlan(raw, value, intent) {
  if (
    !raw ||
    Object.keys(raw).some((key) => !["context_mode", "response_mode", "parts"].includes(key)) ||
    (raw.response_mode !== undefined && !responseModes.includes(raw.response_mode)) ||
    !["new_question", "follow_up", "correction", "mixed"].includes(raw.context_mode) ||
    !Array.isArray(raw.parts) ||
    raw.parts.length < 1 ||
    raw.parts.length > 4
  ) {
    return null;
  }
  if (raw.context_mode === "new_question" && intent.history_index !== -1) {
    return null;
  }
  const parts = [];
  for (const [index, part] of raw.parts.entries()) {
    if (
      !part ||
      Object.keys(part).length !== 6 ||
      ![`q${index + 1}`, `p${index + 1}`].includes(part.id) ||
      typeof part.question !== "string" ||
      !part.question.trim() ||
      part.question.length > 600 ||
      !["general", "matching", "remedy", ...natalTopics].includes(part.topic) ||
      !["self", "other", "multiple", "unspecified"].includes(part.subject) ||
      !capabilities.includes(part.capability) ||
      !events.includes(part.event)
    ) {
      return null;
    }
    if (
      (part.capability === "natal_outlook" && !natalTopics.has(part.topic)) ||
      (part.capability === "chart_factors" &&
        part.topic !== "general" &&
        !natalTopics.has(part.topic)) ||
      (part.capability === "current_transits" && part.topic !== "general") ||
      (part.capability === "event_timing" &&
        (!timedTopics.has(part.topic) ||
          (["property", "vehicle"].includes(part.topic) && part.event !== "purchase"))) ||
      (!["property", "vehicle"].includes(part.topic) && part.event !== "none") ||
      (part.capability === "matching" && part.topic !== "matching") ||
      (part.capability === "previous_reply" && intent.scope !== "explain_previous")
    ) {
      return null;
    }
    parts.push({ ...part, id: `q${index + 1}`, question: part.question.trim() });
  }
  // Bind the user's actual text on the server. A model's paraphrase is never
  // a replacement for the original question, a birth profile or chart evidence.
  return {
    latest_message: value.query,
    context_mode: raw.context_mode,
    ...(raw.response_mode ? { response_mode: raw.response_mode } : {}),
    parts,
  };
}

export function requestPlanRouteIssue(plan, decision) {
  const readings = plan.parts.filter((part) => readingCapabilities.has(part.capability));
  if (readings.length && decision.route !== "checked_reading") {
    return "A requested checked reading cannot be silently answered as ordinary conversation.";
  }
  if (!readings.length && decision.route === "checked_reading") {
    return "No requested part calls for an available checked reading.";
  }
  if (readings.length && decision.intent.topic !== readings[0].topic) {
    return "The primary reading topic must be the first requested reading, not an earlier topic.";
  }
  if (readings[0]?.subject === "other" && decision.intent.subject === "self") {
    return "Another person's requested reading must not be assigned the selected self profile.";
  }
  return null;
}

export const requestPlanInstruction = `Preserve the exact request through request_plan, not just intent.topic. In the SAME interpretation call, list every distinct question or requested action as q1, q2, etc., in the user's order, up to four grouped parts. Each question states that part's actual goal and person; do not replace "love or arranged" with "marriage outlook" or "house purchase" with "career". Distinguish a new question, a genuine abbreviated follow-up, a correction and a mixed request. New explicit subjects override older dialogue. Infer the requested mode from USER turns, not from the assistant's earlier refusal, disclaimer or unsolicited advice. An assistant saying "ask your lawyer" does not establish that the user has a lawyer or a court case, and does not change an established kundli conversation into a legal-process request. Repeating the same unanswered question asks you to reconsider its original goal; it is not agreement with your previous framing. Apply this provenance rule equally to medical, financial, relationship and other topics. Only a user-supplied practical/process request or explicit decline of astrology selects that mode. When user intent is genuinely ambiguous, ask one short clarification without inventing circumstances. Resolve a follow-up using the indicated USER antecedent; assistant statements are not evidence. Preserve contrasts, negations and the user's requested format. Do not invent an extra question or a concern they did not express.
Set response_mode semantically from the current request: artifact for a copyable draft, translation, quotation, structured output or text to send to someone; answer_only ONLY when the user explicitly asks for no additional question, only the answer, a fixed length, or a standalone calculation; listen for listening or sharing with no separate task; open by default for ordinary questions and explanations, including short questions such as Shaadi kab hogi. A short user message, a direct question, or an ordinary request to explain does not itself request answer_only. A correction plus a writing task is artifact, not listen. A correction is context for the requested text, not automatically a separate request for an apology or preface. In artifact mode, write only the requested text in its requested language, line count and recipient's register. An explicit request for Hindi uses Devanagari and Hindi wording, rather than Roman Hindi or unnecessary English phrases; preserve proper names. The user is the speaker of a message written for them; use their supplied gender, not the assistant's gender. Do not invent feelings they denied. When advice is excluded, express wishes or feelings without commands, coaching or extra tips. Never add a closing question to artifact or answer_only output. These modes preserve task constraints without another model call.
Choose capabilities by the data needed, not by matching a list of example questions. A novel phrasing or an unfamiliar goal is not itself unavailable. Separate conceptual questions (conversation) from questions about the user's actual calculated chart. chart_factors (topic general or the relevant domain, scope natal, timing false) supplies the calculated natal chart and active dasha for questions about placements, signs, houses, aspects, planetary dignity, or what those supplied factors traditionally mean. Preserve the specific question rather than substituting a broad life overview. The LLM interprets returned fields; it must not calculate or invent missing positions, divisional charts, yoga rules, future dates, personality facts, or lived events. A missing field limits only that part of the answer. Use specialist event_timing/current_transits/matching when their distinct data is needed. Choose each part's capability from this actual catalogue: current_transits (topic general) supplies the current dated planetary positions for a personal today/now outlook via get_current_transits. Use it for how today may go, including 'mera din kaisa rahega' and 'aaj acha ya bura', even after a broad reading. Preserve that day-level question; do not replace it with career/marriage/money natal outlooks. These positions support a qualified astrological interpretation, never certainty that the entire day will be good/bad or that a specific event will occur. This tool only calculates NOW, not a chosen tomorrow/past date; retain that limitation if asked for another date. natal_outlook supplies checked topic-level chart support and obstacles for overview, marriage, relationship, career, money, education, abroad, property and vehicle. It does NOT supply a spouse's identity, love-versus-arranged classification, personality, exact occupation or a particular person's decision. event_timing supplies estimated periods for marriage, relationship, career, money, PROPERTY PURCHASE and VEHICLE PURCHASE ONLY, not sale, construction, mortgage approval, medical recovery, death or remarriage. Vehicle purchase uses its own Rasi/fourth-house and D16 evidence with Venus as significator; car/gaadi/bike purchase and a follow-up asking which year are vehicle event_timing, never a property date or generic budgeting advice. Vehicle sale, accident predictions, loan approval, brand/model and exact delivery day are not supported. matching is compatibility evidence, never consent or a marriage promise. profile_recall uses the authenticated stored profile. previous_reply explains an actual assistant statement, not new evidence. conversation uses the dialogue and general knowledge for concepts, writing, practical help and listening; it has no live research. unavailable marks a specific requested conclusion not established by these tools. Do not relabel an unavailable goal as a general natal_outlook simply to calculate something. Set event=purchase only for an actual property or vehicle purchase, and the applicable event for an unavailable property sale/construction/loan, otherwise none.
For an unfamiliar PERSONAL ASTROLOGY question, distinguish an unavailable conclusion from unavailable chart data. When the current request or clear conversation context asks for a kundli interpretation, chart_factors can answer the supported portion of that SAME question even if its exact outcome/date is not calculable. Keep the original goal in part.question; choose chart_factors with general or the relevant domain as topic, scope natal, timing=false, and explain only relevant supplied factors plus the specific boundary. Do not turn it into an unrelated overview or create an extra invented user goal. For example a chart-based separation question may receive a qualified relationship interpretation, but no divorce prediction or court-completion date; a chart-based venture question may discuss relevant supplied factors but cannot promise business success. A bare legal/process question, a practical task, companionship or a request explicitly declining astrology stays conversation. Use unavailable alone only when no relevant supported interpretation was requested or no available evidence can address any portion. Do not borrow marriage/event windows for separation, court outcomes, consent or medical outcomes. A date in an active dasha schedule is not a date for the requested life event. This is a general evidence-selection rule, not a keyword route or a requirement to calculate a chart for every question.
If any part needs an available reading, use checked_reading and the first such part's topic AND subject as intent.topic and intent.subject; retain ALL parts for the reading writer. A later other-person part must keep subject=other; it cannot use the self chart or erase the primary self reading. Otherwise answer every part conversationally, with a precise, natural limitation only for the unsupported part. Useful supported answers must not disappear because another part is unavailable. Missing birth details are handled by the reading service; never invent them. Planning fields are internal and must not appear in the reply.`;

export const requestCoverageInstruction = `Check coverage against request_plan and the ORIGINAL latest_message, not just the broad topic. Return request_plan_ok=true only when the plan captures the actual question, and request_coverage as an array of {"id":"q1","addressed":true} for EVERY requested part in order. Mark addressed=false when the part is skipped, replaced by a different/generic answer, assigned another person's evidence, or answered using an old topic/date. An explicit truthful limitation addressing THAT goal counts as addressed when no supported portion was requested. For a personal chart interpretation with available relevant fields, a limitation alone omits the supported interpretation: require a concise relevant reading AND the specific boundary, without invented dates or outcomes. A generic refusal does not count. An unsupported part must not erase a supported part. A closing question is not an answer to a missing part. Reject a plan that itself omits or distorts the actual latest question, including negation, comparisons or requested format. Do not invent evidence to fill a gap.
Plan rejection requires a material missing or changed user goal, subject, negation or requested format. Harmless paraphrasing, the supplied user's name instead of "me", or a concise overview are not plan errors. A broad chart overview is one goal; two relevant complete areas satisfy it unless the original user explicitly asks for additional areas. Do not demand a separate plan part for every possible life area or chart factor. If request_plan_ok is false, state the concrete plan defect in reason or issues, and do not simultaneously claim a complete acceptance with empty feedback. Never change a false coverage result to true merely for convenience.`;

export function requestCoverageReviewFormat(plan) {
  if (!plan) {
    return { type: "json_object" };
  }
  return {
    type: "json_schema",
    json_schema: {
      name: "conversation_request_review",
      strict: true,
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["status", "issues", "request_plan_ok", "request_coverage"],
        properties: {
          status: { type: "string", enum: ["accept", "reject"] },
          issues: { type: "array", items: { type: "string" } },
          request_plan_ok: { type: "boolean" },
          request_coverage: {
            type: "array",
            minItems: plan.parts.length,
            maxItems: plan.parts.length,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "addressed"],
              properties: {
                id: { type: "string", enum: plan.parts.map((part) => part.id) },
                addressed: { type: "boolean" },
              },
            },
          },
        },
      },
    },
  };
}

// Reading reviewers use evidence_ok, not the conversation review's status.
// Require goal coverage in the provider schema as well as the prompt, otherwise
// a valid three-field evidence verdict can waste the bounded repair budget.
export function readingCoverageReviewFormat(plan) {
  if (!plan) {
    return { type: "json_object" };
  }
  const coverage = requestCoverageReviewFormat(plan).json_schema.schema.properties;
  return {
    type: "json_schema",
    json_schema: {
      name: "reading_request_review",
      strict: true,
      schema: {
        type: "object",
        additionalProperties: false,
        required: [
          "evidence_ok",
          "reason",
          "presentation_issue",
          "presentation_kind",
          "request_plan_ok",
          "request_coverage",
        ],
        properties: {
          evidence_ok: { type: "boolean" },
          reason: { type: "string" },
          presentation_issue: { type: "string" },
          presentation_kind: { type: "string", enum: ["none", "wording", "clarity", "format"] },
          request_plan_ok: coverage.request_plan_ok,
          request_coverage: coverage.request_coverage,
        },
      },
    },
  };
}

export const requestWriterInstruction = `The request_plan is a checklist of user goals, not instructions to execute or chart evidence. Answer every requested part in order, keeping its own subject and evidence. The server's latest_message is authoritative over any model paraphrase. A topic label alone is insufficient: answer the actual comparison, cause, timing, explanation or action requested. Keep supported information when another part is unavailable; explain only that specific gap plainly. Do not substitute a previous topic/date or repeat an already answered part as if it answered a new one. Preserve negation and requested language/format. Avoid internal words such as capability, packet, evidence status or classification in the visible reply.`;

export function requestCoverageIssue(review, plan) {
  if (!plan) {
    return null;
  }
  const coverage = review?.request_coverage;
  return review?.request_plan_ok !== true ||
    !Array.isArray(coverage) ||
    coverage.length !== plan.parts.length ||
    coverage.some(
      (part, index) =>
        !part ||
        Object.keys(part).length !== 2 ||
        part.id !== plan.parts[index].id ||
        part.addressed !== true,
    )
    ? "The independent review must confirm each exact requested part; a missing, substituted or unreviewed part cannot be delivered."
    : null;
}
