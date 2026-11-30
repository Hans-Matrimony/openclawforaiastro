// Presentation completeness only: the LLM still chooses the conversation route.
// Never infer a marriage pathway from generic seventh-house support.
export function marriageQuestion(subject, topic) {
  if (!["marriage", "relationship"].includes(topic)) {
    return null;
  }
  const text = String(subject ?? "").replace(/`[^`]*`|"[^"\n]*"|https?:\/\/\S+/gu, "");
  const marriage = /\b(?:sha+di|sadi|vivah|marry|marri?age|marrige|wedding)\b|शादी|विवाह/iu.test(
    text,
  );
  const typeFollowup =
    topic === "marriage" && /\blove\b|लव/iu.test(text) && /\barrang(?:e|ed)?\b|अरेंज/iu.test(text);
  if (!marriage && !typeFollowup) {
    return null;
  }
  const pathway =
    /\barrang(?:e|ed)?\b|\blove\s+(?:marri?age|marrige|sha+di)\b|अरेंज|लव\s*(?:मैरिज|शादी)|प्रेम\s*विवाह/iu.test(
      text,
    );
  const specificPerson =
    /\b(?:crush|girlfriend|boyfriend|gf|bf|this\s+(?:girl|boy|person)|is\s+(?:ladki|ladke)|usse|usi\s+se)\b|क्रश|इसी\s*(?:लड़की|लड़के)|उससे/iu.test(
      text,
    );
  return pathway || specificPerson
    ? { pathway, specific_person: specificPerson, pathway_evidence: "not_established" }
    : null;
}

export function marriageExplanationRequested(value) {
  return /\b(?:mtlv|mtlb|matlab|meaning|meant|explain|samjhao|samjha|samjhaiye)\b|मतलब|समझाइए|समझाओ/iu.test(
    value.query ?? "",
  );
}

export function marriageQuestionIssue(reply, request, { language, explanation = false } = {}) {
  if (!request) {
    return null;
  }
  if (
    request.pathway &&
    !request.specific_person &&
    !explanation &&
    /\bcrush\b|क्रश/iu.test(reply)
  ) {
    return "The current question asks only love versus arranged marriage. Do not bring the earlier crush into this answer.";
  }
  if (
    request.pathway &&
    !explanation &&
    /\b(?:is jawab|pehle bataye|previous answer|earlier answer)\b|इस जवाब|पहले बताए/iu.test(reply)
  ) {
    return "Answer the current love-versus-arranged question directly, rather than explaining the earlier reply.";
  }
  if (
    language === "hinglish" &&
    request.pathway &&
    /\b(?:indicators?|establish\w*|classif\w*|evidential|pathway)\b/iu.test(reply)
  ) {
    return "Use everyday Hinglish, not internal English such as indicators or establish. Say clearly what is and is not known without reciting earlier chart statements.";
  }
  if (request.pathway && !/\blove\b|\barrang(?:e|ed)?\b|लव|अरेंज|प्रेम\s*विवाह/iu.test(reply)) {
    return "Answer the love-versus-arranged question explicitly; generic marriage indications do not answer it. The supplied evidence does not establish that pathway.";
  }
  if (
    request.specific_person &&
    !/\b(?:crush|unke|unki|unka|uske|uski|uska|usse|woh|wo|they|their|that person|this person)\b|क्रश|उनकी|उनका|उनके|उससे/iu.test(
      reply,
    )
  ) {
    return "Address marriage with the specific crush or person, without predicting their decision. Do not substitute a general marriage outlook.";
  }
  return null;
}

export function marriageQuestionFallback(request, language) {
  if (!request) {
    return null;
  }
  const english = language === "english";
  const hindi = language === "hindi";
  const parts = [];
  if (request.specific_person) {
    parts.push(
      english
        ? "Your chart cannot establish whether your crush will choose to marry you."
        : hindi
          ? "आपकी क्रश से शादी होगी या नहीं, यह उनका फैसला जाने बिना नहीं कहा जा सकता।"
          : "Aapki crush se shaadi hogi ya nahi, yeh unke faisle ko jaane bina nahi bataya ja sakta.",
    );
  }
  if (request.pathway) {
    parts.push(
      english
        ? "I cannot currently tell whether your marriage will be love or arranged."
        : hindi
          ? "अभी यह साफ़ नहीं है कि आपकी लव मैरिज होगी या अरेंज मैरिज।"
          : "Abhi yeh saaf nahi hai ki aapki love marriage hogi ya arranged.",
    );
  }
  return parts.join("\n\n");
}
