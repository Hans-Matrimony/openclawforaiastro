// Normalize explicit user-authored forms only. This does not select a person,
// geocode a city, infer AM/PM, save a profile or supply missing birth details.
const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const datePattern =
  /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:January|February|March|April|May|June|July|Julay|Julai|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s*,?\s*\d{4}\b/gi;
const numericDate = /\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})\b/g;
const clock = /\b\d{1,2}:\d{2}(?:\s*(?:am|pm))?\b/gi;

export function normalizeMissingBirthDateSlash(text) {
  // Only recover a separator when the fields, including the year, are present.
  return text.replace(/^[ \t]*(\d{1,2})[ \t]*\/[ \t]*(0?[1-9]|1[0-2])((?:19|20)\d{2})[ \t\r]*$/, "$1/$2/$3");
}

export function explicitHindiClock(text) {
  const digits = text.replace(/[०-९]/gu, digit => String(digit.charCodeAt(0) - 0x0966));
  const match = /^\s*(सुबह|शाम)\s+(\d{1,2})(?:\s*[:.]\s*(\d{2}))?(?:[ \t]*बजे)?(?:[ \t]*(AM|PM))?\s*$/iu.exec(digits);
  if (!match) return null;
  const [, daypart, hour, minute = "00", suffix] = match;
  const period = daypart === "सुबह" ? "AM" : "PM";
  if (+hour < 1 || +hour > 11 || +minute > 59 || (suffix && suffix.toUpperCase() !== period)) return "";
  return `${+hour}:${minute} ${period}`;
}

export function matchingFormText(text) {
  if (typeof text !== "string" || text.length > 8000) {
    return "";
  }
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const clock = explicitHindiClock(lines[i]);
    if (clock === "") return "";
    lines[i] = clock || normalizeMissingBirthDateSlash(lines[i]);
  }
  text = lines.join("\n");
  // Whitespace around a clock's colon changes no value or daypart.
  text = text.replace(/\b(\d{1,2})[ \t]*:[ \t]*(\d{2})(?!\d)/g, "$1:$2");
  // A night qualifier establishes PM for evening hours. Keep midnight and
  // early-hours/date-boundary cases unresolved unless explicitly supplied.
  let invalidNight = false;
  // Closed clock fragments may use a space for the minute separator or attach
  // a night label. Do not reinterpret spaced dates or ranges inside prose.
  const spacedNight = /^\s*(\d{1,2})[ \t]+(\d{2})[ \t]+(raat|rat|ratri|night)\s*$/i.exec(text);
  if (spacedNight) {
    text = `${spacedNight[1]}:${spacedNight[2]} ${spacedNight[3]}`;
  }
  const explicitNight24 = /^\s*(1[89]|2[0-3]):([0-5]\d)[ \t]*(?:raat|rat|ratri|night)\s*$/i.exec(
    text,
  );
  if (explicitNight24) {
    text = `${explicitNight24[1]}:${explicitNight24[2]}`;
  }
  const night = "(?:raat|rat|ratri|night|रात्रि|रात)";
  const toNightClock = (token, period) => {
    const parts = /^(\d{1,2})(?:[:.](\d{1,2}))?$/.exec(token);
    if (
      !parts ||
      +parts[1] < 6 ||
      +parts[1] > 11 ||
      +(parts[2] ?? 0) > 59 ||
      (period && period.toLowerCase() !== "pm")
    ) {
      invalidNight = true;
      return "";
    }
    return `${+parts[1]}:${String(+(parts[2] ?? 0)).padStart(2, "0")} PM`;
  };
  text = text.replace(
    new RegExp(
      `(?<![\\p{L}])${night}[ \\t]+(\\d[\\d:.]*)(?:[ \\t]*(?:baje|bajey|बजे))?(?:[ \\t]*(am|pm))?(?![\\p{L}\\p{N}:.])`,
      "giu",
    ),
    (_, token, period) => toNightClock(token, period),
  );
  text = text.replace(
    new RegExp(
      `\\b(\\d[\\d:.]*)(?:[ \\t]*(am|pm))?(?:[ \\t]+(?:baje|bajey|बजे|ke[ \\t]+timing))?[ \\t]+${night}(?![\\p{L}])`,
      "giu",
    ),
    (_, token, period) => toNightClock(token, period),
  );
  if (invalidNight) {
    return "";
  }
  // A clock must be consumed completely. Never use the valid-looking prefix
  // of seconds, an invalid suffix, or an explicitly unresolved AM/PM choice.
  if (/\b(?:am|pm)[ \t]*(?:ya|or|\/)[ \t]*(?:am|pm)\b/i.test(text)) {
    return "";
  }
  const daypartClock =
    /\b(subah|subh|subha|sub|morning|shaam|sham|evening)[ \t]+(\d[\d:.]*)(?:[ \t]+(?:baje|bajey|o'clock))?(?:[ \t]*(am|pm))?\b/gi;
  for (const match of text.matchAll(daypartClock)) {
    const expected = /^(subah|subh|subha|sub|morning)$/i.test(match[1]) ? "am" : "pm";
    const parts = /^(\d{1,2})(?:[:.](\d{1,2}))?$/.exec(match[2]);
    if (!parts || +parts[1] < 1 || +parts[1] > 11 || +(parts[2] ?? 0) > 59) {
      return "";
    }
    if (match[3] && match[3].toLowerCase() !== expected) {
      return "";
    }
  }
  const normalized = text
    .replace(/\b(\d{1,2})\s*([_:])\s*(\d{1,2})\s*\2\s*(\d{4})\b/g, "$1/$3/$4")
    .replace(/\b(\d{1,4})\s*([/.-])\s*(\d{1,2})\s*\2\s*(\d{4})\b/g, "$1$2$3$2$4")
    .replace(/\b(\d{1,2}) (\d{1,2}) (\d{4})\b/g, "$1/$2/$3")
    // Alternate clock separators need two minute digits and an explicit
    // meridiem. A slash date or "5/5 am" is not silently reinterpreted.
    .replace(/\b(\d{1,2})\s*[-,/]\s*(\d{2})\s*(am|pm)\b/gi, "$1:$2 $3")
    .replace(/\b(0?[1-9]|1[0-2])[ \t]+([0-5]\d)[ \t]*(am|pm)\b/gi, "$1:$2 $3")
    // Normalize only explicit dayparts, never guess AM/PM from a bare hour.
    // Ambiguous night/noon boundaries and conflicting suffixes stay untouched.
    .replace(daypartClock, (original, part, token) => {
      const [hour, minute] = token.split(/[:.]/);
      const h = Number(hour),
        m = Number(minute ?? 0);
      return `${h}:${String(m).padStart(2, "0")} ${/^(subah|subh|subha|sub|morning)$/i.test(part) ? "AM" : "PM"}`;
    })
    .replace(datePattern, (date) => {
      const parts = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)\.?\s*,?\s*(\d{4})$/i.exec(date);
      return `${parts[1]}/${months.indexOf(parts[2].slice(0, 3).toLowerCase()) + 1}/${parts[3]}`;
    })
    .replace(/\b(\d{1,2})\.(\d{2})\s*(am|pm)\b/gi, "$1:$2 $3")
    .replace(/\b(?<![:.\d])(\d{1,2})\s*(am|pm)\b/gi, "$1:00 $2");
  for (const match of normalized.matchAll(/\b\d{1,2}:\d[\d:]*(?:[ \t]*[ap]m\p{L}*)?/giu)) {
    if (!/^\d{1,2}:\d{2}(?:[ \t]*(?:am|pm))?$/i.test(match[0])) {
      return "";
    }
  }
  const dates = [...normalized.matchAll(numericDate)],
    times = [...normalized.matchAll(clock)];
  if (dates.length !== 1 || times.length !== 1) {
    return normalized;
  }
  // A one-line form may contain a name before its date and a literal city after
  // its time. Keep every original word so negations/examples remain rejected.
  const date = dates[0],
    time = times[0];
  const between = normalized.slice(date.index + date[0].length, time.index);
  const suffix = normalized
    .slice(time.index + time[0].length)
    .trim()
    .replace(/^,\s*/, "");
  if (
    time.index < date.index ||
    !/^[\s,;]*(?:(?:time|tob)\s*[:=]\s*)?$/i.test(between) ||
    !suffix ||
    suffix.includes("\n") ||
    suffix.includes(";") ||
    !/^[\p{L}\p{M}][\p{L}\p{M} .'’,-]{0,160}$/u.test(suffix)
  ) {
    return normalized;
  }
  return normalized.slice(0, date.index) + date[0] + "\n" + time[0] + "\n" + suffix;
}
