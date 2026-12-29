import { indiaPlace } from "./assets/dev-v2/india-place-lookup.mjs";
import { spellingTownSource } from "./spelling-town-source.mjs";

// Reuse explicit self address qualifiers even when the bare name resolves to
// a different namesake. Assistant prose is context, never birth-place evidence.
const nameKey = text => text.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase();
const unsafe = /\b(?:not|wrong|incorrect|galat|nahi|nahin|example|suppose|assume|imagine|guessed)\b/iu;
const relative = /\b(?:his|her|their|uska|uski|uske|wife|husband|girlfriend|boyfriend|son|daughter|beta|bete|beti|sister|brother|mother|father)\b|बेट[ाीे]|पत्नी|पति|बहन|भाई|उसक[ाीे]|उनक[ाीे]/iu;
const selfPrefix = /^(?:mera|meri|my)\s+(?:gaon|gaav|gav|village|birthplace)(?:\s+(?:hai|is))?\s*[:,-]?$/iu;
const placeLabel = /^(?:(?:birthplace|place|gaon|gaav|gav|village)\s*[:,-]?)?$/iu;
const selfQuestion = (text) => !relative.test(text) &&
  /\b(?:your|aapki|aapka|apki|apka|apni|apna|tumhari|tumhara)\b/iu.test(text) &&
  /\b(?:birth|birthplace|janam|janm|gaon|village|tehsil|taluka)\b/iu.test(text);
const selfDeclaration = (text) => !relative.test(text) && !unsafe.test(text) &&
  /\b(?:my|mera|meri)\s+(?:birth|dob|details|janam|janm)\b/iu.test(text) &&
  /(?<!\d)(?:\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}[./-]\d{1,2}[./-]\d{1,2})(?!\d)/u.test(text);

// A previously saved hospital label is not a usable coordinate. Recover the
// explicit city from a user-authored answer to a self birthplace question,
// never from the assistant’s paraphrase or a different person’s details.
function hospitalCitySource(value, savedPlace, resolve) {
  if (!/\bhospital\b/iu.test(savedPlace)) return null;
  const turns = [...(value.history ?? []).slice(-20), { role: "user", text: value.query }];
  const candidates = [];
  for (const [index, row] of turns.entries()) {
    const text = typeof row.text === "string" ? row.text.trim() : "";
    if (row.role !== "user" || !text || text.length > 160) continue;
    if (relative.test(text) || unsafe.test(text)) {
      if (candidates.length) return null;
      continue;
    }
    const prior = turns[index - 1];
    if (!candidates.length && (prior?.role !== "assistant" || !selfQuestion(prior.text ?? "") || !/\bhospital\b/iu.test(text))) continue;
    const place = resolve(text);
    if (place && place.name === "Agartala" && /\bagartall?a\b/iu.test(text)) {
      candidates.push({ message_index: index, text, place });
    } else if (candidates.length && place && (place.latitude !== candidates[0].place.latitude || place.longitude !== candidates[0].place.longitude)) {
      return null;
    }
  }
  const latest = candidates.at(-1);
  return latest ? { message_index: latest.message_index, text: latest.text } : null;
}

export function samePlaceReference(left, right) {
  return !!left && !!right && left.name === right.name && left.latitude === right.latitude &&
    left.longitude === right.longitude && left.tzOffset === right.tzOffset;
}

function affirmedBirthplace(value) {
  if (!/^(?:ha|han|haan|yes|ji|जी|हाँ|हां)[.!।]*$/iu.test(value.query.trim())) return null;
  const last = value.history?.at(-1);
  if (last?.role !== "assistant") return null;
  const match = /(?:^|[.!?।]\s*)(?:kya\s+aapka\s+jan[am]*[- ]sth[a]+n\s+(.+?)\s+(?:hi\s+)?(?:hai|tha|thi)|(?:is|was) your (?:birthplace|place of birth)\s+(.+?))\?\s*$/iu.exec(last.text);
  const place = match?.[1] ?? match?.[2];
  return place && !/\b(?:or|ya|date|time)\b|तारीख|समय/iu.test(place) ? place : null;
}

export function confirmedSavedPlace(value, savedPlace, resolve) {
  const place = affirmedBirthplace(value);
  return !!place && samePlaceReference(resolve(savedPlace), resolve(place));
}

export function confirmedUserPlace(value, resolve) {
  const place = affirmedBirthplace(value);
  if (!place) return null;
  const history = (value.history ?? []).slice(-20);
  const source = history.at(-2);
  const text = source?.role === "user" ? source.text.trim() : "";
  // The source must itself identify the place. An assistant's suggestion or a
  // reference to a different person cannot supply a new birthplace.
  if (!text || text.length > 160 || /[\r\n;?]/u.test(text) || relative.test(text) || unsafe.test(text)) return null;
  return samePlaceReference(resolve(text), resolve(place)) ? { message_index: history.length - 2, text } : null;
}

// Link a district answer only to the unresolved saved town explicitly
// supplied by this user. Never take a suggested district from the question.
function districtSource(value, name, anchor, resolve) {
  const turns = [...(value.history ?? []).slice(-20), { role: "user", text: value.query }];
  let town, result;
  for (const [index, row] of turns.entries()) {
    const text = row.text?.trim() ?? "";
    if (row.role !== "user") continue;
    if (relative.test(text) || unsafe.test(text) || /\b(?:instead|actually|correction|wrong|nhi|nahi|change)\b/iu.test(text)) return null;
    const match = anchor.exec(text);
    if (!result && match && !text.includes("?")) town = { message_index: index, text: match[0] };
    const prior = turns[index - 1];
    const district = /^([\p{L}\p{M}]+(?: [\p{L}\p{M}]+){0,2})\s+(?:district|zila|jila)(?:\s+(?:he|hai))?[.!]?$/iu.exec(text);
    if (!district) {
      if (result && /\b(?:district|zila|jila|state|tehsil|birthplace)\b/iu.test(text)) return null;
      continue;
    }
    if (!town || town.message_index === index || result || prior?.role !== "assistant" || relative.test(prior.text) ||
        !anchor.test(prior.text) || !/\b(?:district|zila|jila)\b/iu.test(prior.text)) return null;
    const qualified = town.text + " " + district[1];
    const point = indiaPlace(qualified);
    if (!samePlaceReference(point, resolve(qualified)) || nameKey(point.name) !== nameKey(name)) return null;
    result = { ...town, qualifier_sources: [{ message_index: index, text: district[1] }] };
  }
  return result;
}

export function selfPlaceSource(value, savedPlace, resolve) {
  if (typeof savedPlace !== "string" || !savedPlace.trim()) {
    return null;
  }
  const name = savedPlace.trim();
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const anchor = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "iu");
  const resolved = resolve(name);
  if (!resolved) {
    const district = districtSource(value, name, anchor, resolve);
    if (district) return district;
    const hospital = hospitalCitySource(value, savedPlace, resolve);
    if (hospital) return hospital;
    const town = spellingTownSource(value, savedPlace, resolve);
    if (town) {
      return town;
    }
  }
  // A genuinely qualified saved location keeps the existing profile-change
  // flow. A bare-name match must not discard user-authored region evidence.
  if (resolved && nameKey(resolved.name) !== nameKey(name)) {
    return null;
  }

  const history = (value.history ?? []).slice(-20);
  const turns = [...history, { role: "user", text: value.query }];
  const matches = [];
  for (const [index, turn] of turns.entries()) {
    if (turn?.role !== "user" || typeof turn.text !== "string" || !anchor.test(turn.text)) {
      continue;
    }
    if (unsafe.test(turn.text)) {
      return null;
    }
    if (relative.test(turn.text)) {
      continue;
    }
    const previousIndex = turns.slice(0, index).findLastIndex(row => row?.role === "assistant");
    const previous = turns[previousIndex];
    const personChanged = turns.slice(previousIndex + 1, index)
      .some(row => row?.role === "user" && relative.test(row.text ?? ""));
    const declarationIndex = turns.slice(0, index + 1).findLastIndex(row =>
      row?.role === "user" && typeof row.text === "string" && selfDeclaration(row.text));
    const declaredSelf = declarationIndex >= 0 && !turns.slice(declarationIndex + 1, index)
      .some(row => row?.role === "user" && relative.test(row.text ?? ""));
    for (const line of turn.text.split(/\r?\n/u)) {
      const match = anchor.exec(line);
      if (!match) {
        continue;
      }
      const prefix = line.slice(0, match.index).trim();
      if (!selfPrefix.test(prefix) && !(placeLabel.test(prefix) &&
          ((!personChanged && selfQuestion(previous?.text ?? "")) || declaredSelf))) {
        continue;
      }
      let text = line.slice(match.index).trim();
      // When the self onboarding form requested both place and gender, a
      // closed answer such as "Sagar man" contains two fields, not a region
      // qualifier. Reuse the exact known location substring only when the
      // saved place already resolves. Unrecognized qualifiers still fail.
      const requestedBoth = previous?.role === "assistant" &&
        /^\s*Place of Birth:\s*$/imu.test(previous.text ?? "") &&
        /^\s*Gender:\s*$/imu.test(previous.text ?? "");
      if (resolved && requestedBoth &&
          /^\s*[,;]?\s+(?:male|female|man|woman)[.!]?$/iu.test(text.slice(match[0].length))) {
        matches.push({ message_index: index, text: match[0], place: resolved });
        continue;
      }
      if (text.length > 160 || /[;]/u.test(text) || text.toLowerCase() === name.toLowerCase()) {
        continue;
      }
      const place = resolve(text);
      if (!place && !resolved) {
        return null; // Do not ignore a conflicting newer user qualifier.
      }
      matches.push({ message_index: index, text, place });
    }
  }
  if (resolved) {
    const latest = matches.at(-1);
    // An unresolved qualifier must fail its own lookup rather than quietly
    // reverting to the successfully resolved bare namesake.
    return latest ? { message_index: latest.message_index, text: latest.text } : null;
  }
  const points = new Set(matches.map(row => `${row.place.latitude},${row.place.longitude}`));
  if (points.size !== 1) {
    return null;
  }
  const selected = matches.at(-1);
  return { message_index: selected.message_index, text: selected.text };
}
