import { birthKey } from "./birth-evidence.mjs";
import {
  marriageQuestion,
  marriageQuestionIssue,
  marriageExplanationRequested,
} from "./marriage-question.mjs";
import { profileLanguages } from "./profile-language.mjs";
import { previousReply } from "./reply-explanation.mjs";
import {
  requestPlanSchema,
  parseRequestPlan,
  requestPlanRouteIssue,
  requestPlanInstruction,
} from "./request-plan.mjs";

const topics = [
  "general",
  "overview",
  "marriage",
  "relationship",
  "career",
  "money",
  "education",
  "abroad",
  "property",
  "vehicle",
  "matching",
  "remedy",
];
const subjects = ["self", "other", "multiple", "unspecified"];
const scopes = [
  "natal",
  "person_choice",
  "medical_recovery",
  "bereavement",
  "remarriage",
  "death_prediction",
  "profile_update",
  "profile_recall",
  "profile_collection",
  "explain_previous",
  "listening",
  "sharing",
  "ordinary",
];
const profileFields = ["name", "birth_date", "birth_time", "birth_place", "gender"];
const propertyEvents = ["none", "purchase", "sale", "construction", "loan", "unclear"];
const enumString = (values) => ({ type: "string", enum: values });
const intentProperties = {
  topic: enumString(topics),
  subject: enumString(subjects),
  scope: enumString(scopes),
  timing: { type: "boolean" },
  history_index: { type: "integer" },
  explanation_index: { type: "integer" },
  property_event: enumString(propertyEvents),
  profile_fields: { type: "array", items: enumString(profileFields) },
  response_language: enumString(profileLanguages),
};

export const semanticResponseFormat = {
  type: "json_schema",
  json_schema: {
    name: "conversation_intent",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["route", "reply", "intent", "request_plan"],
      properties: {
        route: enumString(["conversation", "advice", "clarification", "checked_reading"]),
        reply: { type: "string" },
        request_plan: requestPlanSchema(topics, subjects),
        intent: {
          type: "object",
          additionalProperties: false,
          required: Object.keys(intentProperties),
          properties: intentProperties,
        },
      },
    },
  },
};

export const semanticRoutingInstruction = `
# Semantic routing contract
Detect intent.response_language in this SAME call; no user language selection is needed. Choose from the supported native and Roman-script codes in the schema. A current explicit language/script request wins; otherwise infer the language AND script of the user's current meaningful prose. Clear current prose overrides a stale user_context.language app hint. Hindi/Marathi both use Devanagari: distinguish their actual words and grammar. Roman regional prose uses its corresponding Roman mode, not English or Hinglish merely because the letters are Latin. Neutral dates, numbers, names, emoji, brief acknowledgments, or an ambiguous one-word clarification such as May do not change the conversation's language: use the latest meaningful USER prose, then the supplied hint. A quoted message, code, or language name as a topic does not itself request a switch. The detected language governs your reply and every later writer/reviewer/form in this turn. Do not ask the user to select or configure a language. This automatic current-message detection supersedes any earlier instruction to hold the app hint when meaningful user prose clearly uses another supported language.
${requestPlanInstruction}
Return route, reply and intent according to the supplied JSON schema. Infer meaning across spelling mistakes, regional languages, transliteration and short replies; do not require fixed keywords. Intent is a routing description, never chart evidence or permission to write memory.
intent.topic: general, overview, marriage, relationship, career, money, education, abroad, property, vehicle, matching or remedy. Use overview with checked_reading and scope natal for a broad personal chart/life overview, including "Mere baare mai kuch batao" in an astrology conversation or a short "Batao" asking to continue that unanswered overview. This is a fresh broad subject, not another property/marriage date. It requests a concise summary of the available career, relationship and money indications, not invented personality traits or lived events. Use general with conversation for general chart concepts, and with checked_reading, scope natal, timing false and chart_factors for questions about specific factors in the user's own calculated chart. These questions are not a broad overview. A recall of saved birth details remains profile_recall, and a request to be heard remains listening, even after an astrology discussion. intent.subject identifies whose chart is requested: self, other, multiple or unspecified. "My wife's career" is other, not self. "My future wife" is about the user's own marriage outlook. A request about another person's choices is person_choice, not their natal forecast.
A today/now/day-outlook question uses topic general, scope natal, timing false, checked_reading and capability current_transits. It is NOT a lifelong overview, even when the assistant previously gave an irrelevant overview. Preserve the original time horizon on follow-ups such as 'toh aaj acha ya bura'.
An explanation of an already answered overview keeps topic overview with route conversation and scope explain_previous; do not reclassify that meaning request as a fresh chart overview. A short retry after an unanswered/error overview still uses checked_reading with natal scope.
intent.scope: natal for personal astrology; person_choice for a particular person's return, feelings or decisions; medical_recovery for recovery/cure timing; bereavement for a reported real loss; remarriage for another marriage after a prior marriage; death_prediction for lifespan/death timing; profile_update for birth details/corrections; ordinary for conversation, concepts, listening, advice or writing tasks.
Use scope profile_recall with route conversation when the user asks what their saved name or birth details are. Set profile_fields to just the requested fields: name, birth_date, birth_time, birth_place, gender. A question asking what details you remember is a recall request, not a profile update or astrology prediction. The server formats these fields from the authenticated selected profile, which overrides older memories and conversation examples. Set profile_fields to [] for every other scope. Do not use profile_recall for another person's details, a general memory question, a translation/quote request or a mixed request containing a new personal reading.
Use scope profile_collection, topic general, subject self, timing false, route conversation and a single conversation-capability plan part when the user asks which of their OWN profile details are still needed, such as having supplied DOB and asking what else is missing. The server renders the approved missing-field form from confirmed profile values; do not substitute free prose or omit name/gender when unknown. This is neither a profile recall nor an update/save. New actual personal reading requests still use checked_reading, where collection is handled. Do not use profile_collection for another person's details, an example/translation or a mixed request with another goal.
Use scope listening when the user wants to be heard without advice, and sharing when they clarify they were just sharing, including a correction of an emotion they did not report. Use conversation in either case, without unsolicited advice. If the user explicitly welcomes or asks for a question, set response_mode open and include that question; otherwise use listen for quiet listening. The request_plan response_mode determines continuation, not the older scope label alone. These semantically identified requests override an open-conversation continuation_policy; do not require fixed words or force a follow-up. Do not invent an emotion or apologize for an assumption the assistant did not actually make.
intent.timing is true only when the latest user actually asks when, how soon or for an event period. A year in a quote or birth date is not a timing request. "Why?" or "yes or no?" is not a new timing request.
Use scope explain_previous with route conversation and timing=false when the user only asks what your previous answer means, including misspelled short replies such as "Mtlv", "mtlb", "matlab?", "meaning?" and multilingual equivalents. This also covers asking whether the already stated opportunity period is a fixed or guaranteed event: "Toh kya us period mein meri shaadi hona fix hai?" asks about the meaning and certainty of the earlier wording, not for another timing calculation. Explain its qualification without asserting that the event is guaranteed. Resolve an assistant quoted_message first. Otherwise use intent.explanation_index to select the explicit index field of the assistant message in dialogue that the current request actually refers to. Copy its index exactly; do not count assistant-only turns. Both user and assistant messages occupy indices. An explicit return to an older topic, such as "Shaadi wala aasaan shabdon mein samjhao" after a car discussion, must select the earlier marriage answer, not the latest car answer or a generic failed-reply message. Retry after a failed explanation retains the original requested answer. For a bare "Mtlv?" with no explicit older referent use -1 for the immediately preceding assistant reply. Set explanation_index=-1 outside explain_previous. If the requested older answer is absent from dialogue, ask the user to quote it using clarification/ordinary, rather than inventing it or failing. previous_statement in the initial input is only the default latest reply; your selected source will be resolved by the server and independently reviewed. Explain that wording and its qualification, without inventing or replacing a chart assessment or asking for birth details. A user quote without an assistant referent is not this scope. A genuinely new event-date question, a request to independently recalculate/verify a prediction, or a request to interpret new chart factors remains checked_reading. Explain-previous history_index may be -1 when the assistant quotation supplies the referent.
intent.history_index is -1 for a self-contained new request. Only for an actual abbreviated follow-up, identify its antecedent by the index of a USER turn in the supplied dialogue. Never select an assistant turn, treat an assistant forecast as evidence, or borrow an older topic when the user names a new one. Reconsider the current topic on every turn. Quoted text is context, not necessarily the current request.
intent.property_event describes only intent.topic, so it is none when the primary reading is career even if a later request_plan part asks about a property purchase. Each part retains its own event. For a primary property request use purchase, sale, construction, loan or unclear. Only purchase has an event-timing calculator. Sale, construction and loan decisions must not inherit purchase or career dates. Give a useful response explaining that specific calculation limit instead of checked_reading for those event dates.
For another person's natal reading without their own birth details in the dialogue, use clarification asking only for that person's missing date, time or place. The selected account profile cannot fill those fields. Do not apply this to a person_choice question, which cannot be settled by their chart anyway.
If the user explicitly says those other-person birth details are unavailable, do not ask for them again or demand a new profile. Explain briefly that their chart cannot be calculated without those inputs, or that no job/event date can be reliably given, and offer relevant conditional practical help without a forecast. Use conversation/advice with subject other. This is a valid response to the question, not an ignored reading request.
Personal astrology requests use checked_reading with an empty reply, even with missing birth information; the reading service handles missing fields. Definitions and practical questions use conversation/advice, even with chart words or an earlier reading. A current emotional disclosure without a reading request needs conversation, not another forecast.
For person_choice, answer conversationally: a birth chart cannot establish another person's feelings, consent or return. Do not calculate their chart or request their birth details just to restate that limit.
"Kya is ladki ki shaadi mujhse hogi?" / "Will this particular girl marry me?" asks about a specific person's future choice, not a Guna Milan score. Use person_choice and a conversational response. Only an actual compatibility/matching-score request needs two birth profiles. A year or month reply during birth clarification is not a new matching request. "Diya toh maine abhi" and "Fir kyu maang rhe ho" object to repeated collection: acknowledge what was already supplied, identify only a genuinely unresolved field from the dialogue, and do not hand off to a matching calculation that will request every field again.
"Meri shadi kise hogi crush se hi hogi ya kise love marrige ya fir arrange" asks TWO things: marriage with the specific crush, and love versus arranged marriage. Address both, not just the broad marriage outlook. Use conversation/person_choice for the specific-person decision. General marriage indicators and a previously supplied marriage date establish neither that person's choice nor love versus arranged marriage. The available tools do not supply a checked marriage-type classification; do not invent one. For a pure personal love-versus-arranged question, answer this evidential gap directly in conversation/ordinary instead of substituting a seventh-house reading. Conceptual questions about what love or arranged marriage means still get the requested explanation. A general marriage date alone does not ask about type or a crush.
"Meri shadi Love Hogi ya Arrange marrige?" is a fresh question about marriage type, even after an earlier crush or timing answer. Use ordinary, not explain_previous, unless the user actually asks for the meaning of your earlier words. Answer only this current question; do not bring up the old crush or begin "is jawab se" / "pehle bataye". In Hinglish prefer a short natural sentence such as "Abhi yeh saaf nahi hai ki aapki love marriage hogi ya arranged." Do not copy internal terms such as indicators, establish, classification or pathway into the reply. State the gap once. A contextual question is optional and must not ask for facts already supplied; do not repeat the limitation to manufacture a longer answer.
Medical recovery and death timing cannot be established from a chart: use conversation/advice with a brief relevant response, never checked_reading, a prognosis, a recovery year or a death date. A real bereavement needs acknowledgment; never treat the deceased as recovering. Correct an earlier recovery forecast if the dialogue shows one. If the same message also asks a new career/relationship reading, acknowledge the loss in that reading rather than ignoring its current question. A remarriage date is not established by the general marriage calculator; answer the question clearly without inventing a date or handing off for a first-marriage window.
Do not ask for the user's birth details if selected_profile is complete. The self profile is not another person's profile. Preserve explicit profile corrections and ordinary disclosures without inventing saved facts. Follow-ups should address a relevant unresolved detail, never make the user rephrase an intelligible request. Do not ask whether they wanted timing after they explicitly asked when. No generic "what do you mean" when dialogue resolves it.
Profile updates are collected and saved through this WhatsApp chat before reply generation. Do not send the user to app settings, expose internal profile flows, or claim a save without profile_update_status=saved. If a profile update reaches you without a successful save status, say the requested change has not been saved and ask only for the field that needs clarification. Do not claim you can use rejected or unconfirmed birth data for a reading. An old hypothetical story does not invalidate new explicitly actual self details.
`;

// Validate semantics as well as JSON. Malformed handoffs never reach a tool.
export function parseSemanticDecision(
  result,
  value,
  { requirePlan = false, onInvalid = () => {} } = {},
) {
  const invalid = (code) => {
    onInvalid(code);
    return null;
  };
  const i = result?.intent;
  if (
    !i ||
    Object.keys(i).length !==
      7 + Number(i.response_language !== undefined) + Number(i.explanation_index !== undefined) ||
    Object.keys(i).some((key) => !Object.hasOwn(intentProperties, key)) ||
    !topics.includes(i.topic) ||
    !subjects.includes(i.subject) ||
    !scopes.includes(i.scope) ||
    typeof i.timing !== "boolean" ||
    !propertyEvents.includes(i.property_event) ||
    !Number.isInteger(i.history_index) ||
    i.history_index < -1 ||
    (i.explanation_index !== undefined &&
      (!Number.isInteger(i.explanation_index) ||
        i.explanation_index < -1 ||
        (i.scope !== "explain_previous" && i.explanation_index !== -1))) ||
    !Array.isArray(i.profile_fields) ||
    i.profile_fields.length > 5 ||
    new Set(i.profile_fields).size !== i.profile_fields.length ||
    i.profile_fields.some((field) => !profileFields.includes(field))
  ) {
    return invalid("intent_shape");
  }
  if (i.scope === "profile_recall") {
    // Language is inferred by the router, never by parsing profile values.
    if (
      result.route !== "conversation" ||
      i.subject !== "self" ||
      i.topic !== "general" ||
      i.timing ||
      !i.profile_fields.length
    ) {
      return invalid("profile_recall_contract");
    }
  } else if (i.profile_fields.length) {
    return invalid("unexpected_profile_fields");
  }
  // Older recorded decisions have no language field. New provider schemas
  // require it; reject an unknown code rather than guessing from keywords.
  if (i.response_language !== undefined && !profileLanguages.includes(i.response_language)) {
    return invalid("response_language");
  }
  if (
    i.scope === "profile_collection" &&
    (result.route !== "conversation" || i.topic !== "general" || i.subject !== "self" || i.timing)
  ) {
    return invalid("profile_collection_contract");
  }
  if (i.scope === "explain_previous") {
    const prior = previousReply(value, i);
    if (result.route !== "conversation" || i.timing || !prior) {
      return invalid("explanation_referent");
    }
  }
  const dialogue = (value.history ?? []).slice(-20);
  let historyIndex = i.history_index;
  // A listening correction can refer to the assistant's mistaken assumption,
  // without borrowing a user antecedent or chart evidence from that turn.
  if (
    result.route === "conversation" &&
    ["listening", "sharing"].includes(i.scope) &&
    !i.timing &&
    dialogue[historyIndex]?.role === "assistant"
  ) {
    historyIndex = -1;
  }
  // history_index identifies user antecedents; explanation_index separately
  // selects an assistant source. Never conflate these two references.
  if (i.scope === "explain_previous") {
    historyIndex = -1;
  }
  if (historyIndex >= 0 && dialogue[historyIndex]?.role !== "user") {
    return invalid("history_reference");
  }
  const intent = { ...i, history_index: historyIndex };
  if (requirePlan && result.request_plan === undefined) {
    return invalid("missing_request_plan");
  }
  const plan =
    result.request_plan === undefined
      ? undefined
      : parseRequestPlan(result.request_plan, value, intent);
  if (plan === null || (plan && requestPlanRouteIssue(plan, { ...result, intent }))) {
    return invalid("request_plan_contract");
  }
  // The validated calculation request owns this execution flag. Do not lose
  // a requested event period because the model duplicated it as timing=false.
  if (plan?.parts.some((part) => part.capability === "event_timing")) intent.timing = true;
  // A user's timing question does not make natal-factor evidence an event
  // calculator. Derive this execution flag from the validated capability.
  if (
    plan?.parts.some((part) => part.capability === "chart_factors") &&
    !plan.parts.some((part) => part.capability === "event_timing")
  ) {
    intent.timing = false;
  }
  if (
    i.scope === "profile_collection" &&
    plan &&
    (plan.parts.length !== 1 ||
      plan.parts[0].capability !== "conversation" ||
      plan.parts[0].subject !== "self")
  ) {
    return invalid("profile_collection_plan");
  }
  if (i.topic !== "property" && i.property_event !== "none") {
    // A multi-part answer can correctly identify a later property event while
    // also copying it into the legacy primary-topic field. Keep the validated
    // per-part event and clear only that duplicate; never guess a new event.
    if (!plan?.parts.some((part) => part.topic === "property" && part.event === i.property_event)) {
      return invalid("property_event_contract");
    }
    intent.property_event = "none";
  }
  if (i.topic === "overview") {
    const reading = result.route === "checked_reading" && i.scope === "natal";
    const explanation = result.route === "conversation" && i.scope === "explain_previous";
    if (!reading && !explanation) {
      return invalid("overview_scope");
    }
  }
  if (
    result.route === "checked_reading" &&
    [
      "medical_recovery",
      "death_prediction",
      "remarriage",
      "profile_update",
      "profile_recall",
      "explain_previous",
      "listening",
      "sharing",
      "ordinary",
    ].includes(i.scope)
  ) {
    return invalid("reading_scope");
  }
  if (
    result.route === "checked_reading" &&
    i.topic === "property" &&
    i.timing &&
    i.property_event !== "purchase"
  ) {
    return invalid("property_timing_contract");
  }
  const marriageRequest = marriageQuestion(value.query, i.topic);
  const marriageExplanation = marriageExplanationRequested(value);
  if (
    marriageRequest &&
    !plan?.parts.some((part) =>
      ["natal_outlook", "event_timing", "matching"].includes(part.capability),
    ) &&
    (result.route !== "conversation" ||
      (marriageRequest.specific_person && i.scope !== "person_choice") ||
      (marriageRequest.pathway && i.scope === "explain_previous" && !marriageExplanation) ||
      marriageQuestionIssue(result.reply ?? "", marriageRequest, {
        language: i.response_language ?? value.language,
        explanation: marriageExplanation,
      }))
  ) {
    onInvalid(
      marriageRequest.specific_person && i.scope !== "person_choice"
        ? "specific_person_scope"
        : "marriage_request_coverage",
    );
    return null;
  }
  // Older captures/clients have no plan. New provider requests require it in
  // the strict schema; when present, malformed or unsupported plans fail closed.
  return { ...result, intent, ...(plan ? { request_plan: plan } : {}) };
}

export function semanticSubject(value, intent) {
  const antecedent =
    intent?.history_index >= 0 ? (value.history ?? []).slice(-20)[intent.history_index] : null;
  return antecedent?.role === "user"
    ? antecedent.text + "\nFollow-up: " + value.query
    : value.query;
}

export function semanticSelfBirth(value, intent) {
  // A confirmed current form is owned by the extraction service, not routing.
  // Do not bind an old profile over any newly supplied or pending birth fields.
  if (
    intent?.subject !== "self" ||
    intent.scope !== "natal" ||
    !birthKey(value.birth) ||
    value.profile_update_status === "needs_confirmation" ||
    /\d{1,4}[/.:-]\d|\b(?:born|dob|tob|birth\s+(?:date|time|place)|janam|janm)\b|जन्म/iu.test(
      value.query,
    )
  ) {
    return null;
  }
  return { ...value.birth };
}

export function semanticContinuationPolicy(intent, existing, plan) {
  if (["artifact", "answer_only"].includes(plan?.response_mode)) {
    return { mode: "format", reason: "semantic_requested_output" };
  }
  if (plan?.response_mode === "listen") {
    return { mode: "quiet", reason: "listening_only" };
  }
  if (plan?.response_mode === "open") {
    return { mode: "continue", reason: "semantic_open_conversation" };
  }
  if (intent?.scope === "listening") {
    return { mode: "quiet", reason: "listening_only" };
  }
  if (intent?.scope === "sharing") {
    return { mode: "quiet", reason: "just_sharing" };
  }
  return existing;
}
