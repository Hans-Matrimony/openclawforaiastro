import { continuationPolicy } from "./conversation-continuation.mjs";
import { canAskFollowup } from "./friendly-closing.mjs";
import { personaInstruction } from "./persona.mjs";
import { hasPredictionGuarantee } from "./prediction-certainty.mjs";
import { responseLanguageInstruction } from "./response-language.mjs";
import { semanticContinuationPolicy } from "./semantic-routing.mjs";

export async function currentTransitReply(value, evidence, generate, requestPlan) {
  let data = typeof evidence === "string" ? JSON.parse(evidence) : evidence;
  if (data.content) data = JSON.parse(data.content.find((x) => x.type === "text")?.text ?? "{}");
  if (!data.as_of_utc || !Array.isArray(data.gochara) || !data.gochara.length)
    throw Error("Current transit evidence unavailable");
  const packet = {
    as_of_utc: data.as_of_utc,
    gochara: data.gochara,
    natal_moon_sign: data.natal_moon_sign,
  };
  const history = (value.history ?? []).slice(-8);
  const previous = [...history].reverse().find((row) => row.role === "assistant")?.text ?? "";
  const clarifying = ["follow_up", "correction"].includes(requestPlan?.context_mode);
  const policy = semanticContinuationPolicy(null, continuationPolicy(value), requestPlan);
  const payload = {
    question: value.query,
    history,
    evidence: packet,
    followup_allowed:
      policy.mode === "continue" &&
      canAskFollowup("prose", value, true) &&
      !(clarifying && /[?？]/u.test(previous)),
  };
  const instruction =
    "Answer the exact current-day/current-phase question using only the supplied dated transit evidence. Give a qualified astrological interpretation, not a factual guarantee of how the whole day will go. Lead with a brief qualified answer in natural conversational language, then explain one or two actual current factors with their limitations. Never say the day definitely cannot be bad (bilkul bura nahi), predict their mood, or promise smooth plans. One qualifier such as mixed indications is sufficient; do not repeat a certainty disclaimer. Do not substitute a lifelong career/marriage/money overview. Do not claim a transit is in a house or strong/weak unless its own supplied row establishes that. Do not invent emotions, events, illness, loss, actions or natal conditions. For another date, explain that these calculations are for now, not that requested date. Keep the whole reply under 90 words in 2-3 short paragraphs, at most 35 words per paragraph. If followup_allowed, end with one relevant open question about the user's plans today, avoiding already answered or repeated questions. No boilerplate, tool names, scores or technical house-number lists. Return the reply only.\n" +
    responseLanguageInstruction(value) +
    "\n" +
    personaInstruction(value);
  let feedback;
  for (let attempt = 0; attempt < 2; attempt++) {
    const reply = (
      await generate(
        instruction +
          "\nIf a useful closing would repeat an earlier question, omit it and answer the user directly. Do not force another question.",
        JSON.stringify({ ...payload, ...(feedback ? { review_feedback: feedback } : {}) }),
        "write",
      )
    ).trim();
    if (!reply || reply.length > 1600) throw Error("Invalid current-transit answer");
    // A keyword such as "pakka" can occur in a negated qualification. Review
    // the whole claim in context rather than turning that keyword into an error.
    const review = JSON.parse(
      await generate(
        'Review this answer against the exact question, recent conversation and dated transit evidence. Reject invented or mismatched planetary houses/strengths, unsupported daily event or emotion claims, deterministic good/bad promises including guarantees that the day cannot be bad, lifelong overview substituted for today, wrong language, missing direct answer, or repeated/assumptive follow-up. When followup_allowed is false, do not add a question. When true, a relevant new open question is welcome, but omitting a redundant question is correct. A qualified astrological interpretation and an open question are allowed, not factual event predictions. The certainty_keyword flag is only a lexical warning: distinguish a promise from an explicitly negated promise. Return JSON only: {"pass":true,"reason":""} or {"pass":false,"reason":"specific defect"}.',
        JSON.stringify({ ...payload, reply, certainty_keyword: hasPredictionGuarantee(reply) }),
        "review",
      ),
    );
    if (review.pass === true) return reply;
    feedback = String(review.reason).slice(0, 500);
  }
  throw Error("Current transit review failed: " + feedback);
}
