import { matchingFormText } from "./matching-text.mjs";
import { sourceDate, sourceTime } from "./source-engine.mjs";
import { isIndianMatchingCity } from "./assets/dev-v2/matching-birth.mjs";
// Input provenance belongs at the tool boundary, outside the chart calculators.
export function birthKey(birth) {
  let date = String(birth?.date ?? "").trim();
  // Saved WhatsApp profiles retain complete user-authored month names. Reuse
  // the calculator's strict parser; never let Date.parse guess a locale or day.
  try {
    date = sourceDate(date);
  } catch {
    return null;
  }
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(date);
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(date);
  const parts = iso ? [+iso[1], +iso[2], +iso[3]] : dmy ? [+dmy[3], +dmy[2], +dmy[1]] : [];
  const [y, m, d] = parts;
  const day = new Date(Date.UTC(y, m - 1, d));
  // Use the calculator's clock grammar here too. A separate, narrower parser
  // rejected valid saved dayparts and dotted meridiems before calculation.
  let time;
  try {
    time = sourceTime(birth?.time);
  } catch {
    return null;
  }
  const clock = /^(\d{1,2})[:.](\d{2})(?:\.?\s*(am|pm))?$/i.exec(time);
  if (
    !clock ||
    day.getUTCFullYear() !== y ||
    day.getUTCMonth() + 1 !== m ||
    day.getUTCDate() !== d ||
    +clock[2] > 59 ||
    (clock[3] ? +clock[1] < 1 || +clock[1] > 12 : +clock[1] > 23)
  ) {
    return null;
  }
  const hour = clock[3] ? (+clock[1] % 12) + (clock[3].toLowerCase() === "pm" ? 12 : 0) : +clock[1];
  const place = String(birth?.location_name ?? birth?.place ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s*,\s*/g, ",");
  if (!place || place === "unknown") {
    return null;
  }
  return { date: `${y}-${m}-${d}`, time: `${hour}:${+clock[2]}`, place };
}

export function sameBirth(a, b) {
  const x = birthKey(a),
    y = birthKey(b);
  return !!x && !!y && x.date === y.date && x.time === y.time && x.place === y.place;
}

export function suppliedBirth(birth, text) {
  const key = birthKey(birth);
  if (!key || typeof text !== "string" || text.length > 8000) {
    return false;
  }
  text = matchingFormText(text);
  // Negative/correction examples are not affirmative birth facts. Ambiguity asks
  // for confirmation rather than silently selecting one of several profiles.
  if (/\b(?:not|wrong|incorrect|galat|example|suppose|assume|imagine|guessed)\b/i.test(text)) {
    return false;
  }
  const dates = [...text.matchAll(/\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})\b/g)];
  const clocks = [...text.matchAll(/\b\d{1,2}:\d{2}(?:\s*(?:am|pm))?\b/gi)];
  if (dates.length !== 1 || clocks.length !== 1) {
    return false;
  }
  const candidate = birthKey({
    date: dates[0][0],
    time: clocks[0][0],
    location_name: birth.location_name ?? birth.place,
  });
  if (!candidate || candidate.date !== key.date || candidate.time !== key.time) {
    return false;
  }
  // A full line or a labelled field is required: a casual mention of a city
  // elsewhere in the sentence is insufficient, as is a conflicting qualifier.
  const places = text.split(/[\n;]/).map((line) =>
    line
      .trim()
      .toLowerCase()
      .replace(/^(?:place of birth|birth\s*place|location|pob|place|city)\s*[:=]\s*/, "")
      .replace(/\s*,\s*/g, ","),
  );
  return places.includes(key.place);
}

export function matchingForms({ birth, gender, query = "", history = [] }) {
  const newPerson =
    /\b(?:new|another|different|dusri|dusra|dusre|naye|naya|nayi|alag)\s+(?:partner|person|vyakti|girlfriend|boyfriend|gf|bf|wife|husband)\b/i.test(
      query,
    );
  const texts = [
    ...(newPerson ? [] : history).filter((t) => t.role === "user").map((t) => t.text),
    query,
  ].map(matchingFormText);
  // A newer complete form supersedes older partner inputs. Do not select an
  // earlier person's valid dates just because they are still in chat history.
  const forms = texts.filter(
    (text) =>
      /\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})\b/.test(text) &&
      /\b\d{1,2}:\d{2}\b/.test(text),
  );
  return forms.slice(-(["male", "female"].includes(gender) && birthKey(birth) ? 1 : 2));
}

export function confirmedFormBirth(text) {
  const dates = [...text.matchAll(/\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})\b/g)];
  const times = [...text.matchAll(/\b\d{1,2}:\d{2}(?:\s*(?:am|pm))?\b/gi)];
  if (dates.length !== 1 || times.length !== 1) {
    return null;
  }
  const labelled = text
    .split(/[\n;]/)
    .map((line) =>
      /^(?:place of birth|birth\s*place|location|pob|place|city)\s*[:=]\s*(.+)$/i.exec(line.trim()),
    )
    .filter(Boolean);
  const places = labelled.length
    ? labelled.map((row) => row[1])
    : text
        .split(/[\n;]/)
        .map((line) => line.trim())
        .filter((line) => /^[\p{L}\p{M}][\p{L}\p{M} .'’,-]{0,160}$/u.test(line));
  const candidates = places
    .map((location_name) => ({ date: dates[0][0], time: times[0][0], location_name }))
    .filter((form) => suppliedBirth(form, text));
  return candidates.length === 1 ? candidates[0] : null;
}

export function selfMatchingBirths(context) {
  const { birth, gender, query = "", history = [] } = context;
  if (
    !["male", "female"].includes(gender) ||
    !birthKey(birth) ||
    /\b(?:friend|mother|father|sister|brother|daughter|son|dost|behen|bhai)\b/i.test(query)
  ) {
    return null;
  }
  const ownComparison =
    /\b(?:my|our)\s+(?:compatibility|matching|match|guna|gun)\b|\b(?:mera|meri|mere|hamara|humara)\s+(?:guna|gun|matching|match)\b/i.test(
      query,
    );
  const formReply =
    confirmedFormBirth(matchingFormText(query)) ||
    /\b(?:already\s+shared|already\s+(?:gave|given)|how many times|pehle.*(?:diya|bataya))\b/i.test(
      query,
    );
  const lastAssistant =
    [...history].toReversed().find((turn) => turn.role === "assistant")?.text ?? "";
  const respondingToPartnerPrompt =
    formReply && /\byour partner['’]?s?\b.*\bbirth\b|\bpartner ki janam\b/i.test(lastAssistant);
  const forms = matchingForms(context);
  if (forms.length !== 1) {
    return null;
  }
  // A factor/score follow-up can reuse the same user-confirmed partner form
  // supplied in response to our partner prompt. Do not require the user to
  // repeat "our compatibility" on every turn, or bind an unrelated old form.
  const formIndex = history.findLastIndex(
    (turn) => turn.role === "user" && matchingFormText(turn.text) === forms[0],
  );
  const precedingPrompt =
    formIndex < 0
      ? ""
      : (history.slice(0, formIndex).findLast((turn) => turn.role === "assistant")?.text ?? "");
  const breakdownRequest =
    /\b(?:show|list|explain|give|breakdown)\b.{0,100}\b(?:guna|gun|ashtakoota|factors?)\b/i.test(
      query,
    );
  const changedSubject = history
    .slice(formIndex + 1)
    .some(
      (turn) =>
        turn.role === "user" &&
        /\b(?:friend|mother|father|sister|brother|daughter|son|dost|behen|bhai)\b|\b(?:new|another|different|dusri|dusra|dusre|naye|naya|nayi|alag)\s+(?:partner|person|vyakti|girlfriend|boyfriend|gf|bf|wife|husband)\b/i.test(
          turn.text,
        ),
    );
  const continuingConfirmedPair =
    breakdownRequest &&
    formIndex >= 0 &&
    !changedSubject &&
    /\byour partner['’]?s?\b.*\bbirth\b|\bpartner ki janam\b/i.test(precedingPrompt);
  if (!ownComparison && !respondingToPartnerPrompt && !continuingConfirmedPair) {
    return null;
  }
  const partner = confirmedFormBirth(forms[0]);
  if (!partner || sameBirth(partner, birth)) {
    return null;
  }
  const other = gender === "male" ? "female" : "male";
  const labelledGenders = [...forms[0].matchAll(/(?:^|[\n;])\s*gender\s*[:=]\s*(male|female)\b/gi)];
  if (
    labelledGenders.length > 1 ||
    (labelledGenders[0] && labelledGenders[0][1].toLowerCase() !== other)
  ) {
    return null;
  }
  return { [gender]: birth, [other]: partner };
}

// Restore qualifiers the model omitted, never discard qualifiers or infer a
// different city. The unchanged evidence check still verifies both people.
export function confirmedMatchingArguments(args, context) {
  const normalized = { ...args };
  const { birth, gender } = context;
  const query = matchingFormText(context.query ?? "");
  const confirmedPair = selfMatchingBirths(context);
  if (confirmedPair) {
    for (const [person, input] of Object.entries(confirmedPair)) {
      normalized[`${person}_birth_date`] = input.date;
      normalized[`${person}_birth_time`] = input.time;
      normalized[`${person}_location_name`] = input.location_name ?? input.place;
    }
    return normalized;
  }
  // An explicit saved-profile comparison has two authoritative inputs already:
  // this account's canonical profile and one complete, gender-labelled partner
  // form. Bind those inputs rather than accepting model transcription errors.
  if (
    ["male", "female"].includes(gender) &&
    birthKey(birth) &&
    /\b(?:my|meri|mera|mere)\s+(?:saved\s+)?profile\b/i.test(query) &&
    /\b(?:partner|girlfriend|boyfriend|wife|husband|gf|bf)\b/i.test(query)
  ) {
    const dates = [
      ...query.matchAll(/\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})\b/g),
    ];
    const clocks = [...query.matchAll(/\b\d{1,2}:\d{2}(?:\s*(?:am|pm))?\b/gi)];
    const fields = query.split(/[\n;]/);
    const places = fields
      .map((line) =>
        /^(?:place of birth|birth\s*place|location|pob|place|city)\s*[:=]\s*(.+)$/i.exec(
          line.trim(),
        ),
      )
      .filter(Boolean);
    const genders = fields
      .map((line) => /^gender\s*[:=]\s*(male|female)[.!]?$/i.exec(line.trim()))
      .filter(Boolean);
    const other = gender === "male" ? "female" : "male";
    if (
      dates.length === 1 &&
      clocks.length === 1 &&
      places.length === 1 &&
      genders.length === 1 &&
      genders[0][1].toLowerCase() === other
    ) {
      const partner = { date: dates[0][0], time: clocks[0][0], location_name: places[0][1] };
      if (suppliedBirth(partner, query)) {
        for (const [person, input] of [
          [gender, birth],
          [other, partner],
        ]) {
          normalized[`${person}_birth_date`] = input.date;
          normalized[`${person}_birth_time`] = input.time;
          normalized[`${person}_location_name`] = input.location_name ?? input.place;
        }
        return normalized;
      }
    }
  }
  const recent = matchingForms(context);
  for (const person of ["male", "female"]) {
    const candidate = {
      date: args[`${person}_birth_date`],
      time: args[`${person}_birth_time`],
      location_name: args[`${person}_location_name`],
    };
    const key = birthKey(candidate);
    if (!key) {
      continue;
    }
    const locations = [];
    if (context.gender === person && birthKey(context.birth)) {
      locations.push(context.birth.location_name ?? context.birth.place);
    }
    for (const text of recent) {
      for (const line of text.split(/[\n;]/)) {
        const place = line
          .trim()
          .replace(/^(?:place of birth|birth\s*place|location|pob|place|city)\s*[:=]\s*/i, "");
        if (suppliedBirth({ ...candidate, location_name: place }, text)) {
          locations.push(place);
        }
      }
    }
    const proofs = locations.filter((place) => {
      const proof = { ...candidate, location_name: place };
      const full = birthKey(proof);
      const suppliedParts = full?.place.split(",");
      const candidateParts = key.place.split(",");
      // The writer may append India to a supplied Indian city. Restore the
      // original input, never remove a user qualifier or accept a foreign city.
      const addedCountryOnly = suppliedParts?.length === 1 && candidateParts.length === 2 &&
        /^(?:india|in)$/.test(candidateParts[1]) && isIndianMatchingCity(suppliedParts[0]);
      return (
        suppliedParts?.[0] === candidateParts[0] &&
        (addedCountryOnly || candidateParts.slice(1).every((part) => suppliedParts.slice(1).includes(part))) &&
        ((context.gender === person && sameBirth(proof, context.birth)) ||
          recent.some((text) => suppliedBirth(proof, text)))
      );
    });
    const unique = new Map(
      proofs.map((place) => [birthKey({ ...candidate, location_name: place }).place, place]),
    );
    if (unique.size === 1) {
      normalized[`${person}_location_name`] = [...unique.values()][0];
    }
  }
  return normalized;
}

export function matchingEvidence(args, { birth, gender, query = "", history = [] }) {
  const texts = [...history.filter((t) => t.role === "user").map((t) => t.text), query];
  const newPerson =
    /\b(?:new|another|different|dusri|dusra|dusre|naye|naya|nayi|alag)\s+(?:partner|person|vyakti|girlfriend|boyfriend|gf|bf|wife|husband)\b/i.test(
      query,
    );
  // A new person must be established by this message, never an older partner
  // form. Complete current inputs are still valid; a subject change is not an
  // unconditional ban on calculating the newly supplied comparison.
  const recent = matchingForms({ birth, gender, query, history: newPerson ? [] : history });
  return (
    ["male", "female"].every((person) => {
      const candidate = {
        date: args[`${person}_birth_date`],
        time: args[`${person}_birth_time`],
        location_name: args[`${person}_location_name`],
      };
      return (
        (gender === person && sameBirth(candidate, birth)) ||
        recent.some((text) => suppliedBirth(candidate, text))
      );
    }) &&
    (() => {
      const male = {
        date: args.male_birth_date,
        time: args.male_birth_time,
        location_name: args.male_location_name,
      };
      const female = {
        date: args.female_birth_date,
        time: args.female_birth_time,
        location_name: args.female_location_name,
      };
      // Identical details are legitimate only with independent evidence for the
      // second person, never by copying the account profile into both roles.
      return (
        !sameBirth(male, female) ||
        (["male", "female"].includes(gender) &&
          sameBirth(male, birth) &&
          texts.some(
            (text) =>
              /\b(?:partner|girlfriend|boyfriend|gf|bf|wife|husband|her|his)\b/i.test(text) &&
              suppliedBirth(male, text),
          )) ||
        (texts.filter((text) => suppliedBirth(male, text)).length >= 2 &&
          texts.some((text) =>
            /\b(?:partner|girlfriend|boyfriend|gf|bf|wife|husband|her|his)\b/i.test(text),
          ))
      );
    })()
  );
}

export function invalidGunaScore(reply, results) {
  const claims = [
    ...reply.matchAll(/\b(\d+(?:\.\d+)?)\s*(?:\/|out\s+of|of|mein\s+se)\s*36\b/gi),
    ...reply.matchAll(
      /\b(?:total\s+gu(?:n|na)|guna(?:\s+milan)?(?:\s+score)?|gun\s+score)\s*(?:[:=]|is|hai|hain)?\s*(\d+(?:\.\d+)?)\b/gi,
    ),
    ...reply.matchAll(/\b(\d+(?:\.\d+)?)\s+gu(?:n|na)\s+(?:hai|hain|mile|milte)\b/gi),
  ];
  if (!claims.length) {
    return false;
  }
  const scores = results.flatMap((raw) => {
    try {
      const g = JSON.parse(raw)?.guna_milan;
      return g?.status === "ok" &&
        g.score_max === 36 &&
        Number.isFinite(g.score_points) &&
        g.score_points >= 0 &&
        g.score_points <= 36
        ? [g.score_points]
        : [];
    } catch {
      return [];
    }
  });
  return scores.length !== 1 || claims.some((match) => +match[1] !== scores[0]);
}
