// Narrow presentation edits to conversational drafts, before semantic review.
// Quoted speech, code and URLs retain their original wording.
const protectedText =
  /(```[\s\S]*?```|`[^`\n]*`|"[^"\n]*"|“[^”\n]*”|‘[^’\n]*’|(?<!\w)'[^'\n]*'(?!\w)|https?:\/\/[^\s]+)/gu;
const pronouns = {
  tum: "aap",
  tumne: "aapne",
  tumhe: "aapko",
  tumko: "aapko",
  tumhara: "aapka",
  tumhari: "aapki",
  tumhare: "aapke",
};
const imperatives = {
  karo: "kijiye",
  batao: "bataiye",
  rakho: "rakhiye",
  dekho: "dekhiye",
  suno: "suniye",
};
const mapped = (word, words) =>
  word[0] === word[0].toUpperCase()
    ? words[word.toLowerCase()].replace(/^./u, (c) => c.toUpperCase())
    : words[word.toLowerCase()];
export function requestedMessageDraft(value) {
  return (
    value.requested_artifact === true ||
    /\b(?:draft|copy\s+kar|message\s+likh|write\s+(?:a\s+)?message)\b/iu.test(value.query ?? "") ||
    (/\b(?:chh?ota|shorter|shorten|normal|formal)\b/iu.test(value.query ?? "") &&
      /\b(?:draft|copy\s+kar|message\s+likh|write\s+(?:a\s+)?message)\b/iu.test(
        (value.history ?? []).filter((t) => t.role === "user").at(-1)?.text ?? "",
      ))
  );
}

function respectful(text) {
  return (
    text
      .replace(/\b(?:tum|tumne|tumhe|tumko|tumhara|tumhari|tumhare)\b/giu, (word) =>
        mapped(word, pronouns),
      )
      .replace(
        /\b(kar|dekh|rakh|le|pi|sun|soch|samajh|likh|padh|bol|kha|pooch|mat|saans)\s+lo\b/giu,
        "$1 lijiye",
      )
      .replace(/\b(keh|bata|bol)\s+do\b/giu, "$1 dijiye")
      .replace(/\b(?:karo|batao|rakho|dekho|suno)\b/giu, (word) => mapped(word, imperatives))
      .replace(/\b(sakte|sakti|chahte|chahti)\s+ho\b/giu, "$1 hain")
      .replace(/\baap\s+ho\b(?!\s+(?:sakt|rahe|rahi|gaye|gayi))/giu, "aap hain")
      // This impersonal feeling construction needs no assumption about gender.
      .replace(
        /(^|[.!?]\s+)((?:(?:Aaj|Abhi)\s+)?(?:bahut\s+)?)akel[ai]\s+feel\s+ho\s+rah[ai]\s+hai\b/giu,
        "$1$2akelapan mehsoos ho raha hai",
      )
  );
}
export function normalizeCompanionLanguage(reply, value) {
  if (!/^(?:hinglish|hindi|hi)$/iu.test(value.language ?? "")) {
    return reply;
  }
  // Copyable messages use the recipient's register, even without quotation
  // marks. Semantic review, not mechanical pronoun replacement, checks them.
  if (value.preserve_requested_draft && requestedMessageDraft(value)) {
    return reply;
  }
  return reply
    .split(protectedText)
    .map((part, index) => (index % 2 ? part : respectful(part)))
    .join("");
}

// Catch a conversational footer, not quoted speech or the user's requested
// draft. Keep the text intact so the bounded writer can repair it in context.
export function companionInstructionEcho(reply, value) {
  if (
    /\b(?:repeat|quote|translate|draft|write|confirm|promise)\b|दोहराइए|अनुवाद|लिखिए|पुष्टि|वादा/iu.test(
      value.query,
    )
  ) {
    return false;
  }
  const prose = reply
    .split(protectedText)
    .filter((_, index) => index % 2 === 0)
    .join(" ");
  return prose
    .split(/[.!?।\n]+/u)
    .some(
      (sentence) =>
        /\b(?:advice|salah|salaah)\b|सलाह/iu.test(sentence) &&
        /\b(?:questions?|sawaal|sawal)\b|सवाल|सवालों|प्रश्न/iu.test(sentence) &&
        /\b(?:no|not|won't|wont|without|nahi|nahin)\b|नहीं|(?:^|\s)न(?:\s|$)/iu.test(sentence) &&
        (/\b(?:I|I'm|I'll|Main|mein)\b|मैं/iu.test(sentence) ||
          /(?:^|[;—–:])\s*(?:koi\s+)?(?:no\s+)?(?:advice|salah|salaah|सलाह)\b/iu.test(sentence)),
    );
}
