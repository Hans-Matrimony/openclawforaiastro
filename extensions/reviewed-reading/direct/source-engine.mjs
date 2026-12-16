import { explicitHindiClock, matchingFormText, normalizeMissingBirthDateSlash } from "./matching-text.mjs";

function normalizeBirthDigits(text) {
  // Each listed Indic decimal block starts at a code point ending in hex 6.
  return text.normalize("NFKC").replace(/[\u0966-\u096f\u09e6-\u09ef\u0a66-\u0a6f\u0ae6-\u0aef\u0b66-\u0b6f\u0be6-\u0bef\u0c66-\u0c6f\u0ce6-\u0cef\u0d66-\u0d6f]/gu,
    (digit) => String(digit.charCodeAt(0) % 16 - 6));
}

// Keep the supplied calculation/judgment code unchanged; adapt only input formatting.
export function sourceDate(value) {
  const text = normalizeMissingBirthDateSlash(normalizeBirthDigits(String(value ?? "").trim()))
    .replace(/^(\d{1,2})(?:st|nd|rd|th)?\s+day of\s+(?=[a-z])/i, "$1 ")
    // The WhatsApp collector also accepts closed comma-separated dates.
    // Preserve that source format when reading older history or another person.
    .replace(/^(\d{4})\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})$/, "$1-$2-$3")
    .replace(/^(\d{4})\s*([/._:'’ -])\s*(\d{1,2})\s*\2\s*(\d{1,2})$/, "$1-$3-$4")
    .replace(/^(\d{1,2})\s*,\s*(\d{1,2})\s*,\s*(\d{4})$/, "$1/$2/$3")
    .replace(/^(\d{1,2})\s*([_:\u0027\u2019])\s*(\d{1,2})\s*\2\s*(\d{4})$/, "$1/$3/$4")
    .replace(/^(\d{1,4})\s*([/.-])\s*(\d{1,2})\s*\2\s*(\d{1,4})$/, "$1$2$3$2$4");
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const dmy = /^(\d{1,2})([/. -])(\d{1,2})\2(\d{4})$/.exec(text);
  const compact = /^(\d{2})(\d{2})(\d{4})$/.exec(text);
  // WhatsApp stores user-authored month names verbatim. Normalize only an
  // explicit complete date; Date.parse would guess locale/roll invalid days.
  const months = [
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
  ];
  const monthNumber = (name) => {
    let token = String(name).toLowerCase().replace(/\.$/, "");
    if (["sitamber", "sitambar"].includes(token)) {
      token = "september";
    }
    if (["julay", "julai"].includes(token)) {
      token = "july";
    }
    return (
      months.findIndex(
        (month) =>
          token === month ||
          token === month.slice(0, 3) ||
          (month === "september" && (token === "sept" || token === "septem")),
      ) + 1
    );
  };
  const namedDmy = /^(\d{1,2})(?:st|nd|rd|th)?[\s/-]*([a-z]+\.?)[\s,/-]+(\d{4})$/i.exec(text);
  const namedMdy = /^([a-z]+\.?)\s+(\d{1,2})(?:st|nd|rd|th)?[\s,]+(\d{4})$/i.exec(text);
  const parts = iso
    ? [+iso[1], +iso[2], +iso[3]]
    : dmy
      ? [+dmy[4], +dmy[3], +dmy[1]]
      : compact
        ? [+compact[3], +compact[2], +compact[1]]
        : namedDmy
          ? [+namedDmy[3], monthNumber(namedDmy[2]), +namedDmy[1]]
          : namedMdy
            ? [+namedMdy[3], monthNumber(namedMdy[1]), +namedMdy[2]]
            : [];
  const [year, month, day] = parts;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    throw new Error("Invalid birth date");
  }
  return `${day}/${month}/${year}`;
}

export function sourceTime(value) {
  // The intake parser already accepts these two explicit clock values.
  const namedClock = String(value ?? "").trim().toLowerCase();
  if (namedClock === "midnight") return "00:00";
  if (namedClock === "noon") return "12:00";
  const supplied = normalizeBirthDigits(String(value ?? ""))
    // Closed Punjabi clock expressions with an explicit daypart. The bare
    // word ਵਜੇ establishes a clock, not AM/PM; do not infer missing dayparts.
    .replace(
      /^\s*(?:(ਸਵੇਰੇ|ਸ਼ਾਮ|ਸ਼ਾਮ)\s*)?(\d{1,2})(?:\s*[:.]\s*(\d{2}))?\s*ਵਜੇ\s*(ਸਵੇਰੇ|ਸ਼ਾਮ|ਸ਼ਾਮ)?\s*$/u,
      (original, before, hour, minute, after) => {
        const part = before ?? after;
        if (!part || (before && after) || +hour < 1 || +hour > 11 || +(minute ?? 0) > 59) return original;
        return `${hour}:${minute ?? "00"} ${part === "ਸਵੇਰੇ" ? "AM" : "PM"}`;
      },
    )
    .replace(/\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s*$/i, "")
    // A closed Odia morning clock carries an explicit daypart. Do not require
    // the user to translate it or repeat AM/PM before source calculation.
    .replace(
      /^\s*(?:sakal|ସକାଳ)\s*(\d{1,2})(?:\s*[:.]\s*(\d{2}))?\s*(?:ta|ଟା)(?:\s*(?:bele|ବେଳେ))?\s*$/iu,
      (_clock, hour, minute) => `${hour}:${minute ?? "00"} AM`,
    );
  const clock =
    explicitHindiClock(supplied) ?? (
    /^\s*\d{1,2}(?:[:.]|[ \t]+)\d{2}[ \t]*(?:raat|rat|ratri|night)\s*$/i.test(supplied) ||
    /^\s*(?:subah|subh|subha|sub|morning|shaam|sham|evening)[ \t]+\d{1,2}[ \t]*:[ \t]*\d{2}(?:[ \t]*(?:am|pm))?\s*$/i.test(
      supplied,
    )
      ? matchingFormText(supplied)
      : supplied);
  const text = clock
    .trim()
    .replace(/\b([ap])\s*\.?\s*m\.?$/i, "$1M")
    .replace(/\b(?:morning|subah|subh|subha|sub)\s*$/i, "AM")
    .replace(/\b(?:evening|afternoon|shaam|sham)\s*$/i, "PM")
    .replace(/(?:सुबह|सकाळी|সকাল|ସକାଳ)\s*$/u, "AM")
    .replace(/(?:दोपहर|शाम|सायंकाळी|संध्याकाळी|সন্ধ্যা)\s*$/u, "PM")
    // Normalize the daypart first so an explicit hour such as "8 morning"
    // has the same meaning as the collector's already accepted "8 AM".
    .replace(/^(\d{1,2})[ \t]*(AM|PM)$/i, "$1:00 $2")
    .replace(/^(\d{1,2})[ \t]+(\d{2})\s*(AM|PM)$/i, "$1:$2 $3")
    .replace(/^(\d{1,2})\s*[:.,/-]\s*(\d{2})\s*(AM|PM)$/i, "$1:$2 $3");
  const match = /^(\d{1,2})\s*[:.]\s*(\d{2})(?::([0-5]\d))?(?:\.?\s*(AM|PM))?$/i.exec(text);
  if (!match) {
    throw new Error("Invalid birth time");
  }
  const [, hours, minutes, , daypart] = match;
  let hour = +hours;
  if (+minutes > 59 || (daypart ? hour < 1 || hour > 12 : hour > 23)) {
    throw new Error("Invalid birth time");
  }
  if (daypart) {
    hour = (hour % 12) + (daypart.toUpperCase() === "PM" ? 12 : 0);
  }
  return `${String(hour).padStart(2, "0")}:${minutes}`;
}

export async function sourceReading(
  name,
  args,
  birth,
  { loadEngine = () => import("./assets/dev-v2/engine.mjs"), rawSource = false } = {},
) {
  const input = { ...args };
  if (name === "get_match_report") {
    for (const person of ["male", "female"]) {
      input[`${person}_birth_date`] = sourceDate(input[`${person}_birth_date`]);
      input[`${person}_birth_time`] = sourceTime(input[`${person}_birth_time`]);
    }
  } else if (name !== "get_horary_prediction") {
    input.birth_date = sourceDate(input.birth_date || birth?.date);
    input.birth_time = sourceTime(input.birth_time || birth?.time);
    input.location_name ||= input.birth_location_name || birth?.location_name || birth?.place;
    if (!input.location_name) {
      throw new Error("Birth location missing");
    }
  } else {
    input.location_name ||= birth?.location_name || birth?.place;
  }
  const engine = await loadEngine();
  if (!Object.hasOwn(engine, name) || typeof engine[name] !== "function") {
    throw new Error("Unknown source reading");
  }
  const result = await engine[name](input);
  if (name !== "get_horoscope_predictions") {
    return result;
  }
  // Keep the upstream calculations intact; adapt its UI instructions to our
  // existing reading contract without injecting its example date or a closing.
  let changed = false;
  const adapted = {
    ...result,
    content: result.content.map((part) => {
      if (part.type !== "text") {
        return part;
      }
      let data;
      try {
        data = JSON.parse(part.text);
      } catch {
        return part;
      }
      if (!Array.isArray(data.dasha?.upcoming_antardashas)) {
        return part;
      }
      const sourceStyle =
        "Use verdict_signals ke positive/negative factors se seedha topic-specific verdict do: negative factors zyada hain to negative, mixed hain to mixed. JAWAB CHHOTA RAKHO: 3-4 chhoti lines, direct answer aur sirf relevant chart reason; no report or generic reassurance. For timing, consider upcoming_antardashas and next_mahadasha, not a default current-period end year. These are period boundaries, not guaranteed event dates or automatically favorable windows. Any suggested period is an interpretation, not a calculated event date; explain its topic-specific support and do not invent missing dates or factors. For fields/choices questions answer the choices, without an unsolicited year. Use the existing two-part reading format: explanation then short verdict. This result already contains the period schedule; do not call the same tool again for unchanged inputs. Another tool is needed only for missing evidence. Keep technical scores internal and leave the friendly follow-up to the separate companion stage.";
      data.instruction = rawSource
        ? sourceStyle
        : "Use verdict_signals and the calculated chart to explain this question's positive, negative or mixed indication. For timing, consider upcoming_antardashas and next_mahadasha; do not default to the current antardasha end year or reuse another topic's date. These are period boundaries, not guaranteed event dates or automatically favorable windows. Name a month-year window only when the chart supports its relevance to this topic; explain the specific supporting reason. Do not invent missing dates or a favorable period. Follow the existing two-part reading format and display terminology rules. Reuse this tool result for the same birth inputs in this turn; call another tool only for genuinely missing evidence. Do not generate the companion follow-up here.";
      data.evidence_scope = {
        coverage:
          "Selected factors are not an exhaustive assessment: do not claim an only supportive factor. Natal placement does not mean a planet enters that house once during its antardasha. Use complete plain-language sentences; preserve the supported period and mixed/negative conditions.",
        placements:
          "birth_chart contains natal placements only; current house transits require get_current_transits",
        timing:
          "dasha dates are calculated period boundaries; this tool does not calculate event-specific windows",
        interpretation:
          "verdict_signals describe current topic factors, not future period scores; a new period alone does not establish improvement",
      };
      changed = true;
      return { ...part, text: JSON.stringify(data) };
    }),
  };
  return changed ? adapted : result;
}
