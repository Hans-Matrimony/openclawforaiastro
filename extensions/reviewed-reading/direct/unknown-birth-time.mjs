const explicitUnknown = /(?:\b(?:my\s+)?birth\s+time\b.{0,25}\b(?:unknown|not known|no idea|don['’]?t know|do not know|don['’]?t remember)\b|\b(?:don['’]?t|do not)\s+(?:know|remember)\s+(?:(?:my|the)\s+)?birth\s+time\b|\b(?:janm|janam|birth|mera|meri)\s+(?:ka\s+)?(?:time|samay)\b.{0,20}\b(?:nahin?|nhi)\s+(?:pata|maloom|yaad)\b|(?:जन्म|जनम)(?: का)?\s*(?:समय|टाइम).{0,16}नहीं\s*(?:पता|मालूम|याद))/iu;
const answerOnly = /^\s*(?:(?:birth\s+)?(?:time|taim|samay)\s+)?(?:nahin?\s+(?:pata|yaad|maloom)|nhi\s+pata|(?:i\s+)?(?:don['’]?t|do not)\s+(?:know|remember)|no idea|unknown|पता नहीं|नहीं पता|याद नहीं)[.!।]*\s*$/iu;
const timeQuestion = /(?:\b(?:birth time|time of birth|jan(?:am|m)(?: ka)? samay|tob)\b|\bjan(?:am|m)\b[^.!?\n]{0,50}\b(?:tareekh|tithi|date)\b[^.!?\n]{0,30}\b(?:time|samay)\b|जन्म(?: का)?\s*समय)/iu;
const otherPerson = /\b(?:his|her|their|wife|husband|partner|daughter|son|friend|mother|father|uska|uske|uski|unki|unka|bete|beti|pati|patni)\b|(?:उनका|उसका|उसकी|बेटे|बेटी|पति|पत्नी)/iu;

export function selectedBirthTimeUnknown(text) {
  return /\b(?:unknown|no idea|not sure|no sure|not known|(?:don['’]?t|do not)\s+(?:know|remember)|nah(?:i|in)\s+(?:pata|yaad|maloom)|nhi\s+pata|(?:pata|maloom|yaad)\s+nah(?:i|in))\b|(?:पता नहीं|नहीं पता|याद नहीं|समय मालूम नहीं)/iu.test(text);
}

export function selfBirthTimeUnknown(turns) {
  return turns.some(({ role, text }, index) => {
    if (role !== "user" || otherPerson.test(text) ||
        /\b(?:for example|suppose|hypothetical|imagine|sample profile)\b/iu.test(text)) return false;
    if (explicitUnknown.test(text)) return true;
    const previous = turns[index - 1];
    const ownUnknownClause = /\b(?:samay|time|timing)\s+(?:toh?\s+)?(?:(?:nahin?|nhi)\s+(?:pata|yaad|maloom)|(?:pata|yaad|maloom)\s+(?:nahin?|nhi))\s+mujhe\b/iu;
    if (ownUnknownClause.test(text) &&
        (/\b(?:birth|born|janm|janam)\b/iu.test(text) ||
          (previous?.role === "assistant" && timeQuestion.test(previous.text) && !otherPerson.test(previous.text)))) {
      return true;
    }
    return answerOnly.test(text) && previous?.role === "assistant" &&
      timeQuestion.test(previous.text) && !otherPerson.test(previous.text);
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
