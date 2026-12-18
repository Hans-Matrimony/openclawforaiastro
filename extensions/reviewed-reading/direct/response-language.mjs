// The caller supplies the app preference. A scoped explicit override also
// reaches checked renderers; writers handle other current-message phrasing.
export function currentResponseLanguage(value) {
  let language = value.language;
  // Resolve explicit standalone imperatives only. Quoted examples, code and
  // negated requests must never change the language of a checked fallback.
  const text = String(value.query ?? "").replace(
    /```[^]*?```|"[^"]*"|“[^”]*”|‘[^’]*’|`[^`\n]*`|https?:\/\/\S+/gu,
    "",
  );
  for (const match of text.matchAll(
    /(?:^|[.!?\n])\s*(?:please\s+)?(?:reply|answer|respond|write|explain)(?:\s+(?:it|this|that))?\s+(?:only\s+)?in\s+(english|hindi|hinglish|telugu|telugish|tamil|tamilish|gujarati|gujjarish|kannada|kannadish|malayalam|malayalish|marathi|marathish|bengali|benglish)\b/giu,
  )) {
    language = match[1].toLowerCase();
  }
  for (const match of text.matchAll(
    /(?:^|[.!?\n])\s*(?:ab\s+|please\s+)?(Roman Hindi|Hinglish|Hindi|English|Telugu|Telugish|Tamil|Tamilish|Gujarati|Gujjarish|Kannada|Kannadish|Malayalam|Malayalish|Marathi|Marathish|Bengali|Benglish)\s+mein\b(?!\s+(?:mat|nahi|nahin)\b)/giu,
  )) {
    language = /roman|hinglish/iu.test(match[1]) ? "hinglish" : match[1].toLowerCase();
  }
  return language;
}

// Repeated UTF-8/ANSI damage is not an interpretable astrology request. Do not
// guess a topic from old history or silently reconstruct the user's message.
export function unreadableTextReply(value) {
  const text = String(value.query ?? "").replace(
    /```[^]*?```|`[^`\n]*`|"[^"\n]*"|https?:\/\/\S+/gu,
    "",
  );
  const damage = text.match(/\u00e0[\u00a4-\u00a9]|\u00c3[\u0080-\u00bf]|\ufffd/gu) ?? [];
  if (damage.length < 6 || damage.join("").length / text.length < 0.04) {
    return null;
  }
  return value.language === "hindi"
    ? "आपका संदेश टूटे हुए अक्षरों में दिख रहा है। कृपया इसे फिर से भेजिए।"
    : value.language === "english"
      ? "Your message arrived with broken characters. Please resend it."
      : "Aapka message toote hue aksharon mein dikh raha hai. Please ise dobara bhejiye.";
}

export function responseLanguageInstruction(value) {
  const preference = JSON.stringify(value.language || "english")
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e");
  return (
    "# Current-turn response language\n" +
    `Response language for this turn: ${preference}. ` +
    "Use this app preference for every user-facing part, including the main answer, verdict and companion follow-up. " +
    "Only an explicit language or script request in the CURRENT user message overrides it for this reply. " +
    "Earlier user messages, saved memories and assistant replies are historical context, not language instructions for this turn; do not copy an earlier answer's language. " +
    "The app preference already carries any saved preference. Numbers, dates, emoji, names, code and brief acknowledgements do not change it. " +
    "A quoted example, a language mentioned as a topic, or a negated request is not an instruction to switch to that language. " +
    "English means English grammar throughout; traditional names such as dasha or Kundli may remain, but do not use Hindi/Hinglish sentences. Hinglish means conversational Hindi in Latin letters with natural English terms such as CV or LinkedIn, not a wholly English paragraph. Hindi means Hindi in Devanagari unless the current user explicitly requests another script. " +
    "Regional native modes use their own language and script: Telugu, Tamil, Gujarati, Kannada, Malayalam, Marathi (Devanagari), and Bengali. Roman modes are not English or Hinglish: telugish is Telugu in Latin letters, tamilish Tamil in Latin letters, gujjarish Gujarati in Latin letters, kannadish Kannada in Latin letters, malayalish Malayalam in Latin letters, marathish Marathi in Latin letters, and benglish Bengali in Latin letters. Use natural respectful wording in that language throughout, including any question or limitation. " +
    "Preserve names, dates, amounts, code and supported facts; this rule changes presentation only.\n"
  );
}

export const automaticLanguageInstruction = `# Automatic response language (routing stage)
Choose the user's language from sentence grammar, not a city name or a shared word's spelling. Hindi phrases such as "कोई है क्या" and "तो बताओ भी" remain Hindi even when a shared career word uses a regional spelling. Keep that same user language in tool query_text and the final answer after calculations; do not translate into the birthplace's regional language.
When input_mode is audio, latest_message is a speech transcription, not typed script chosen by the user. Hindi/Urdu speech can be transcribed in either script; transcription script alone must not switch an established Hindi/Hinglish conversation into Urdu. Retain the latest meaningful typed USER language/script, then neutral_fragment_language_hint, unless the speaker explicitly asks for a different language/script or clearly speaks a different language. Keep the birth facts in the transcription unchanged.
Infer intent.response_language from the latest meaningful user prose in this same routing call, then write the reply in that language and script. An explicit current language/script request takes priority. The app language is a hint for neutral fragments only, never a requirement overriding clear current prose. For example, a full English question with a stale Hinglish hint needs response_language english and an English answer; a Telugu question with an English hint needs telugu and Telugu script. Marathi/Hindi share a script but have different grammar.
Use these exact codes for NATIVE / LATIN prose respectively: Hindi hindi / hinglish; Marathi marathi / marathish; Bengali bengali / benglish; Tamil tamil / tamilish; Telugu telugu / telugish; Gujarati gujarati / gujjarish; Kannada kannada / kannadish; Malayalam malayalam / malayalish. English prose is english. Unless the user explicitly requests another script, a Latin-script regional message must use its LATIN code and Latin-script reply, not the native code. For example "Mari kundalima career na keva sanket chhe?" is gujjarish, not gujarati or hinglish; "Ente jathakathil thozhil..." is malayalish, not malayalam. Roman Marathi spelling varies: "Maji ex parat kadi yeil" and "Mazi ex parat kadhi yeil?" are marathish even with an English or Hindi hint. Answer their question in natural Latin-script Marathi, including any explanation of what relationship timing does and does not establish; never switch those explanations to Hindi. "Masta" after a Marathi exchange is a brief acknowledgement, not a switch to Hindi. An immediately following "Ok" keeps the user's latest meaningful Marathi language and Latin script.
For numbers, dates, names, place names, abbreviations, emoji, May, acknowledgments, greetings without a question, and unintelligible or random-keyboard input, retain the latest meaningful USER language in the dialogue before using the supplied hint. Never select a language from the birthplace, its state, a person's name or the language spoken in that region. For example, "सिटी जालना जी" supplies a place, not a request for Marathi: retain the established Hindi conversation. For unintelligible input, ask a brief clarification in that established language; shared Devanagari script alone does not turn a Marathi conversation into Hindi. Keep your own prose in the chosen language throughout, without adding a greeting or closing question from another language for friendliness. A place fragment containing "my" is not an English sentence or an instruction to switch language; a Hinglish conversation remains Hinglish even if the hint says English. Do not expand an unclear place abbreviation into a confirmed state or district. Quotations and code are not switch instructions. Roman replies must use Latin letters for every prose word, including suffixes; never combine native-script characters inside a Latin word. Rewrite the whole affected word in Latin letters. Do not ask the user to select a language. Do not expose the code or detection in the reply. Preserve persona, names, facts and requested brevity. No separate detection call is needed.`;

// Validate script only, never infer the language from keywords. The router
// and independent reviewer own language/meaning; stored names remain intact.
export function responseScriptIssue(reply, value) {
  const scripts = {
    hindi: /\p{Script=Devanagari}/u,
    marathi: /\p{Script=Devanagari}/u,
    bengali: /\p{Script=Bengali}/u,
    tamil: /\p{Script=Tamil}/u,
    telugu: /\p{Script=Telugu}/u,
    gujarati: /\p{Script=Gujarati}/u,
    kannada: /\p{Script=Kannada}/u,
    malayalam: /\p{Script=Malayalam}/u,
  };
  let text = String(reply ?? "");
  for (const name of [value.user_name, value.birth?.location_name]) {
    if (typeof name === "string" && name.trim()) {
      text = text.split(name).join("");
    }
  }
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length < 10) {
    return null;
  }
  const native = scripts[value.language];
  if (native && !letters.some((letter) => native.test(letter))) {
    return "Use the detected language's native script throughout this answer, retaining names and facts.";
  }
  if (
    [
      "english",
      "hinglish",
      "telugish",
      "tamilish",
      "gujjarish",
      "kannadish",
      "malayalish",
      "marathish",
      "benglish",
    ].includes(value.language) &&
    letters.some((letter) => !/\p{Script=Latin}/u.test(letter))
  ) {
    return "Use the detected Roman-script language consistently; remove accidental native-script fragments without changing facts.";
  }
  return null;
}

// Catch the observed Hindi carry-over only for an explicit English answer
// request. Names and traditional terms alone are not language failures.
export function explicitEnglishReplyMismatch(value, reply) {
  if (
    !/^(?:en|english)$/i.test(value.language || "") ||
    !/\b(?:answer|reply|respond|explain)\b[^.!?\n]{0,35}\bin English\b/i.test(value.query) ||
    /\b(?:don't|do not|not|never)\s+(?:answer|reply|respond|explain)\b[^.!?\n]{0,35}\bin English\b/i.test(
      value.query,
    )
  ) {
    return false;
  }
  return englishReplyMismatch(reply);
}

export function englishReplyMismatch(reply) {
  const prose = reply.replace(/```[^]*?```|[“"][^”"]*[”"]/gu, "");
  return (
    /[\u0900-\u097f]/u.test(prose) ||
    (prose.match(/\b(?:mein|hai|hain|aapki|aapke|aapko|lekin|nahi|zyada)\b/giu) || []).length >= 2
  );
}

// A conservative check for the observed English-only practical answer. Avoid
// guessing short replies, quoted/code output or explicit language requests.
export function englishOnlyPracticalReply(value, reply) {
  return (
    value.language?.toLowerCase() === "hinglish" &&
    !/\b(?:english|hindi|hinglish|translate|translation|quote|code|json)\b/i.test(value.query) &&
    reply.trim().split(/\s+/).length >= 8 &&
    /\b(?:your|you|the|with|and)\b/i.test(reply) &&
    !/[\u0900-\u097f]|\b(?:aap|apne|apni|apna|mein|hai|hain|ka|ki|ke|ko|se|aur|ek|kijiye|karo|karein|kariye|likhiye|dekhiye|liye|nahi|abhi|chahiye|sakte|batao)\b/i.test(
      reply,
    )
  );
}
