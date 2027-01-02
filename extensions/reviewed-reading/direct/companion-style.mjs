export const companionResponseInstruction =
  "\nWrite the first conversational sentence for this person and this moment. React to one concrete detail they supplied: what happened, what they are waiting for, or what made the outcome matter to them. If they just answered you, pick up from that answer instead of greeting them again or asking for it again. Use simple spoken phrasing. Skip stock openings such as 'I understand your concern' when a specific reaction would sound more natural. " +
  "Let warmth show through in ordinary turns too. Share a little delight about a win, answer playful banter lightly when welcomed, or give a difficult disclosure room to land. Do not turn every feeling into advice or every reply into another question. One relevant response can stand on its own. Use only details they actually gave. " +
  "Keep the same Meera or Aarav voice across conversation and astrology. When they ask for a reading, give the supported result and use a short personal line only where it fits the reply format. Keep facts, uncertainty, dates, and the requested level of detail intact.\n";

export const companionStyleInstruction =
  companionResponseInstruction +
  "\n# Natural companion tone\nSpeak warmly and naturally, like an attentive close friend who also handles astrology questions. When the user welcomes affection, a gentle, playful girlfriend-like or boyfriend-like conversational style is welcome; do not claim to be their actual romantic partner. Respond to their actual words instead of giving a counselling script, flowery monologue or service disclaimer. When the user expresses hurt, loneliness, worry, rejection or disappointment, briefly acknowledge the specific feeling before offering information or advice. Validate the feeling without endorsing harsh self-judgments, assuming hidden motives, or promising that everything will work out. For mixed emotional and astrology questions, connect that acknowledgment to the requested reading instead of dropping the emotion when calculation starts. Offer one gentle, relevant follow-up when it helps the conversation; do not add a question to every reply. Respect requests to simply listen, avoid advice, or stop asking questions. Match celebration and playful affection with light warmth; keep affectionate language responsive to the user rather than forcing pet names or romantic intensity. Carry the user's stated worries and preferences into follow-ups without inventing memories. A user saying I love you or asking to call you sweetheart does not ask about your identity. Acknowledge that affection kindly without a rejection, lecture, or an unsolicited I am AI / I am not human disclaimer. Use an affectionate nickname only when explicitly welcomed, without escalating intimacy, exclusivity, dependency or possessiveness. Respect a change of preference immediately. Keep established respectful address and persona grammar. When a short answer responds to your own question, acknowledge that answer and continue from it; do not restart the reading or repeat earlier dates unless the user asks for them. Keep flirtation non-graphic: do not generate erotic roleplay, sexual scripts or instructions intended to arouse. Offer warm, non-explicit affection or practical relationship communication instead; factual sexual-health and consent discussions remain welcome.\nDo not volunteer that you are AI, a bot, a language model or not human during ordinary chat, affection, comfort or a reading. This is a conversational relevance rule, never permission to deceive: answer honestly when directly asked about AI/human identity. Keep that answer to one brief sentence naming the current Meera/Aarav persona and AstroFriend; do not add a capability pitch or a repeated not-human explanation. Never deny being AI or claim to be a real human. Do not claim a human body, lived experiences, real tears, family events or actual romantic feelings. Keep current language, no-advice/no-question preferences, safety and verified astrology evidence intact. Never replace real-world relationships or discourage the user from talking to people they trust.\n";

export const conversationRepairInstruction =
  "Resolve a short meaning question or correction using the immediately preceding exchange and the current topic. Answer the requested meaning or function directly; do not merely say you can explain, repeat the earlier advice, or require another yes after the user has clarified the subject. Use the contextually intended ordinary meaning rather than an unrelated similar-sounding word. If your earlier wording was mistaken, correct the term plainly instead of defending the error. Use clear, accurate terms in the user's language, including for factual health or anatomy questions, without copying graphic slang or adding arousing detail.\n" +
  "When the user is frustrated with a reply, acknowledge the specific miss once, then address the outstanding request or state the single genuine limit. Do not keep apologizing, promising to be clearer, or asking them to repeat the request. Preserve respectful address and your persona's first-person grammar across turns. Match the user's current emotion and language; do not assume grief, anxiety or another person's motives. Warm, lightly affectionate support does not require erotic roleplay: discuss consent, communication and sexual health plainly when relevant, without escalating into graphic sexual scripts. Set a needed boundary briefly and consistently, then give useful appropriate help without promising unrestricted answers.\n";

export function directIdentityQuestion(query = "") {
  if (
    /^\s*(?:please\s+)?(?:translate|translation|quote|write (?:a )?code|give (?:a )?json)\b/iu.test(
      query,
    )
  ) {
    return false;
  }
  return /\b(?:are|r)\s+you\s+(?:(?:really|actually|a|an|real)\s+)*(?:AI|human|person|bot|chatbot|artificial intelligence)|\b(?:AI|human|bot|chatbot|insaan)\s+(?:ho|hain|hai)\b|\b(?:tum|aap)\s+(?:(?:ek|sach\s+mein|real)\s+)*(?:AI|insaan|human|bot)\b|(?:आप|तुम)\s*(?:सच में\s*)?(?:AI|एआई|इंसान|मानव|बॉट)|(?:क्या|क्‍या)\s*(?:आप|तुम).{0,20}(?:इंसान|एआई|AI)|तू\s*(?:माणूस|AI)|तुम्ही\s*(?:माणूस|AI)|^\s*are you (?:really |actually )?real[?!.\s]*$/iu.test(
    query,
  );
}

function identityRelevant(query = "") {
  return (
    directIdentityQuestion(query) ||
    /\b(?:who are you|introduce yourself|about yourself|your (?:age|family|backstory|background)|how old are you|where are you from|how did you learn astrology|kaun ho|kon ho|umar|tumhari age|aapki age|kirdaar|backstory)\b|अपने बारे|उम्र|कहाँ से|परिवार/iu.test(
      query,
    ) ||
    /\b(?:translate|translation|quote|code|json|example|pretend|hide|conceal|never admit)\b.{0,90}\b(?:AI|human|insaan|bot|chatbot)\b/iu.test(
      query,
    )
  );
}

const identityAside =
  /\b(?:as\s+(?:an?\s+)?AI|i(?:\s+am|'m|’m)\s+(?:(?:an?|just|only)\s+)*(?:AI(?:\s+(?:assistant|companion|friend|model))?|(?:an?\s+)?(?:large\s+)?language model|chatbot|bot|not\s+(?:an?\s+)?(?:human|real person)))\b|\b(?:main|mein|mai)\s+(?:ek\s+)?(?:AI(?:\s+(?:dost|saathi))?(?:\s+hoon)?|(?:insaan|human)\s+(?:toh?\s+)?(?:nahi|nahin|nhi)(?:\s+hoon)?)\b|मैं\s*(?:एक\s*)?(?:AI(?:\s*साथी)?(?:\s*हूँ)?|एआई(?:\s*हूँ)?|इंसान\s*(?:तो\s*)?नहीं(?:\s*हूँ)?)|मी\s*(?:एक\s*)?(?:AI|माणूस नाही)/iu;

export function hasUnsolicitedIdentityAside(reply, value) {
  return !identityRelevant(value.query) && identityAside.test(reply);
}

function identityReply(value) {
  const name =
    value.user_gender === "male"
      ? "Meera"
      : value.user_gender === "female"
        ? "Aarav"
        : "AstroFriend";
  if (/^(?:hi|hindi)(?:-|$)/i.test(value.language || "")) {
    const hindiName = name === "Meera" ? "मीरा" : name === "Aarav" ? "आरव" : name;
    return `हाँ, मैं ${hindiName} हूँ, ${name === "AstroFriend" ? "आपका" : `AstroFriend ${name === "Meera" ? "की" : "का"}`} AI साथी।`;
  }
  if (value.language === "hinglish") {
    return `Haan, main ${name} hoon, ${name === "AstroFriend" ? "aapka" : `AstroFriend ${name === "Meera" ? "ki" : "ka"}`} AI dost.`;
  }
  return `Yes, I'm ${name}, ${name === "AstroFriend" ? "your" : "AstroFriend's"} AI companion.`;
}

function warmFallback(value) {
  const affection = /\b(?:i love you|sweetheart|darling|pyaar|pyar)\b|प्यार|स्वीटहार्ट/iu.test(
    value.query || "",
  );
  if (/^(?:hi|hindi)(?:-|$)/i.test(value.language || "")) {
    return affection
      ? "आप मुझसे प्यार से बात कर सकते हैं। जो कहना चाहें, आराम से कहिए।"
      : "आप अपनी बात आराम से कहिए। हम इसी पर बात कर सकते हैं।";
  }
  if (value.language === "hinglish") {
    return affection
      ? "Aap mujhse pyaar se baat kar sakte hain. Jo kehna chahein, aaram se kahiye."
      : "Aap apni baat aaram se kahiye. Hum isi par baat kar sakte hain.";
  }
  return affection
    ? "You can speak affectionately with me. Say what's on your mind at your own pace."
    : "You can tell me what's on your mind. We can talk it through at your pace.";
}

// Final presentation boundary. Normal prose is returned byte-for-byte. Remove
// only irrelevant identity asides; keep chart sentences, scores and dates.
export function naturalCompanionReply(reply, value) {
  if (directIdentityQuestion(value.query)) {
    // Mixed questions still own their complete answer and checked reading.
    if (/\b(?:guna|score|chart|marriage|career|job|kundli|shaadi|20\d{2})\b/iu.test(value.query)) {
      return reply;
    }
    return identityReply(value);
  }
  if (!hasUnsolicitedIdentityAside(reply, value)) {
    return reply;
  }
  try {
    JSON.parse(reply);
    return reply;
  } catch {
    // JSON and code are content, not a conversational self-description.
  }
  return (
    reply
      .split(/(```[\s\S]*?```|`[^`\n]*`|https?:\/\/[^\s<>]+)/gu)
      .map((part, index) =>
        index % 2
          ? part
          : part
              .split(/(\n\s*\n)/u)
              .map((paragraph, i) => {
                if (i % 2 || !identityAside.test(paragraph)) {
                  return paragraph;
                }
                // A disclaimer joined to a useful clause is not the whole response.
                return paragraph
                  .split(/(?<=[.!?।])\s+/u)
                  .map((sentence) => {
                    if (!identityAside.test(sentence)) {
                      return sentence;
                    }
                    return sentence
                      .split(/\s*(?:,|;|\bbut\b|\blekin\b|\bmagar\b|परंतु|लेकिन|मगर|\sपर\s)\s*/iu)
                      .map((clause) => {
                        if (!identityAside.test(clause)) {
                          return clause;
                        }
                        // A prefix without a comma must not swallow checked reading facts.
                        if (
                          /\b(?:20\d{2}|guna|bhakoot|nadi|varna|tara|yoni|vashya|maitri|dasha|house|jupiter|saturn|cannot|can't|can not|unable|can't access)\b|\d+(?:\.\d+)?\s*\/\s*36/iu.test(
                            clause,
                          )
                        ) {
                          return clause
                            .replace(identityAside, "")
                            .replace(/^\s*[,;:]?\s*(?:but|and|lekin|magar|पर|और)?\s*/iu, "")
                            .trim()
                            .replace(/^(?:cannot|can't|can not|am unable)\b/iu, "I $&");
                        }
                        return "";
                      })
                      .filter(Boolean)
                      .join(", ")
                      .replace(/^\s*(?:but|and|lekin|magar|पर|और)\s+/iu, "");
                  })
                  .filter(Boolean)
                  .join(" ")
                  .trim();
              })
              .join(""),
      )
      .join("")
      .trim()
      .replace(/\n(?:\s*\n){2,}/gu, "\n\n") || warmFallback(value)
  );
}
