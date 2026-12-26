const explicitUnknown = /(?:\b(?:my\s+)?birth\s+time\b.{0,25}\b(?:unknown|not known|no idea|don['’]?t know|do not know|don['’]?t remember)\b|\b(?:don['’]?t|do not)\s+(?:know|remember)\s+(?:(?:my|the)\s+)?birth\s+time\b|\b(?:janm|janam|birth|mera|meri)\s+(?:ka\s+)?(?:time|samay)\b.{0,20}\b(?:nahin?|nhi)\s+(?:pata|maloom|yaad)\b|(?:जन्म|जनम)(?: का)?\s*(?:समय|टाइम).{0,16}नहीं\s*(?:पता|मालूम|याद))/iu;
const answerOnly = /^\s*(?:(?:birth\s+)?(?:time|taim|samay)\s+)?(?:nahin?\s+(?:pata|yaad|maloom)|nhi\s+pata|(?:i\s+)?(?:don['’]?t|do not)\s+(?:know|remember)|no idea|unknown|पता नहीं|नहीं पता|याद नहीं)[.!।]*\s*$/iu;
const timeQuestion = /(?:\b(?:birth time|time of birth|jan(?:am|m)(?:\s+ka)?[\s-]+(?:samay|time|vel)|tob)\b|\bjan(?:am|m)\b[^.!?\n]{0,50}\b(?:tareekh|tithi|date)\b[^.!?\n]{0,30}\b(?:time|samay)\b|(?:जन्म|जनम)(?:\s*का)?[\s-]*(?:समय|वेळ))/iu;
const otherPerson = /\b(?:his|her|their|wife|husband|partner|daughter|son|friend|mother|father|uska|uske|uski|unki|unka|bete|beti|pati|patni)\b|(?:उनका|उसका|उसकी|बेटे|बेटी|पति|पत्नी)/iu;

export function selectedBirthTimeUnknown(text) {
  return /\b(?:unknown|no idea|not sure|no sure|not known|(?:don['’]?t|do not)\s+(?:know|remember)|nah(?:i|in)\s+(?:pata|yaad|maloom)|nhi\s+pata|(?:pata|maloom|yaad)\s+nah(?:i|in))\b|(?:पता नहीं|नहीं पता|याद नहीं|समय मालूम नहीं)/iu.test(text);
}

export function selfBirthTimeUnknown(turns) {
  return turns.some(({ role, text }, index) => {
    if (role !== "user" || otherPerson.test(text)) return false;
    if (explicitUnknown.test(text)) return true;
    const previous = turns[index - 1];
    return answerOnly.test(text) && previous?.role === "assistant" &&
      timeQuestion.test(previous.text) && !otherPerson.test(previous.text);
  });
}

const hour = "(?:[01]?\\d|2[0-3])(?::[0-5]\\d)?";
const daypart = "(?:am|pm|morning|evening|night|afternoon|subah|shaam|sham|raat|dopahar|सुबह|शाम|रात|दोपहर)";
const clockRange = new RegExp(
  `(?<![\\d/.-])${hour}(?:\\s*${daypart})?\\s*(?:[–—-]|\\b(?:to|se|te|ya|or|and)\\b|से|ते|या)\\s*${hour}(?![\\d/.-])`,
  "iu",
);
const commaClockRange = new RegExp(
  `(?<![\\d/.-])${hour}\\s*,\\s*${hour}\\s*(?:baje|banje|बजे)\\s*(?:k[eia]\\s+)?(?:beech|bich|बीच)`,
  "iu",
);
const daypartOrClockLabel = new RegExp(`\\b${daypart}\\b|सुबह|शाम|रात|दोपहर|\\b(?:o['’]?clock|baje|banje)\\b|बजे`, "iu");

export function selfBirthTimeRange(turns) {
  return turns.some(({ role, text }, index) => {
    if (role !== "user" || typeof text !== "string" || otherPerson.test(text)) return false;
    const normalized = text.normalize("NFKC").replace(/[०-९]/gu, digit => String(digit.charCodeAt(0) - 0x966));
    if (!clockRange.test(normalized) && !commaClockRange.test(normalized)) return false;
    if (timeQuestion.test(normalized)) return true;
    const previous = turns[index - 1];
    if (!daypartOrClockLabel.test(normalized) || previous?.role !== "assistant") return false;
    const clauses = String(previous.text ?? "").split(/[.!?।\n]+/u);
    const timeClause = clauses.findIndex(clause => timeQuestion.test(clause));
    return timeClause >= 0 && !otherPerson.test(clauses.slice(0, timeClause + 1).join(" "));
  });
}

export const unknownTimeWording = "\nIf the user says the birth time is unknown, use the date and birthplace for the available general reading. Never ask for the time again. Local midnight is a calculation reference only. When date_only_planet_signs are returned, open with one useful topic-relevant observation grounded in those signs and use everyday language. Skip the event timing verdict format, month or year ranges, time-sensitive placements, and explanations of the calculation process. If the user asks when, a short timing limitation may follow the actual outlook. For a requested reading, if the date or birthplace is genuinely missing after checking the supplied profile and conversation, ask for that specific detail directly in the user's language. If only birthplace is missing, ask which city or village they were born in. Do that instead of ending with a refusal or describing why you need it. Do not ask them to repeat the date, give a postcode, or provide an exact birth time.";

export async function dateOnlyBirthOutlook(subject, date, location) {
  const { dateOnlyPlanetSigns } = await import("./assets/dev-v2/engine.mjs");
  return {
    status: "precision_unavailable",
    subject,
    unavailable_fields: ["time"],
    reference_time: "00:00 local, not a known birth time",
    date_only_planet_signs: dateOnlyPlanetSigns(date, location),
    reason: "Use the date-only signs for a helpful broad reply in the user's language. Do not ask for the birth time again, report midnight as their birth time, or infer houses, ascendant, dashas, an exact location or event dates. If asked for timing, give the supported broad outlook without suggesting a precise window.",
  };
}
