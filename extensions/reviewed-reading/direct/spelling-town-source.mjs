import { sourceDate, sourceTime } from "./source-engine.mjs";

const key = text => String(text ?? "").trim().toLowerCase();
const relative = /\b(?:his|her|their|uska|uski|uske|wife|husband|girlfriend|boyfriend|son|daughter|beta|bete|beti|sister|brother|mother|father)\b|बेट[ाीे]|पत्नी|पति|बहन|भाई|उसक[ाीे]|उनक[ाीे]/iu;
const correction = /\b(?:not|wrong|incorrect|galat|nahi|nahin|instead|correction|actually|example|suppose|assume|imagine|guessed)\b|गलत|नहीं/iu;
const label = (text, name) => new RegExp(`^\\s*(?:${name})\\s*[-:]\\s*([^\\r\\n]+)\\s*$`, "imu").exec(text)?.[1]?.trim();
const town = text => label(text, "town");

// A local-spelling answer adds to the birth town already supplied; it does not
// erase that town. Reuse only a complete, matching birth form and its explicit
// district, never an arbitrary nearby town or another person's address.
export function spellingTownSource(value, savedPlace, resolve) {
  const turns = [...(value.history ?? []).slice(-20), { role: "user", text: value.query }];
  const index = turns.findLastIndex(row => row?.role === "user" && key(row.text) === key(savedPlace));
  if (index < 1 || turns[index - 1]?.role !== "assistant" ||
      !/(?:local|sthaniya|sthaniy|sthaniya bhasha wali|स्थानीय).{0,25}(?:spell|वर्तनी)/iu.test(turns[index - 1].text ?? "") ||
      relative.test(turns[index - 1].text ?? "")) {
    return null;
  }
  const candidates = [];
  for (let i = 0; i < index; i++) {
    const row = turns[i];
    if (row?.role !== "user" || !town(row.text)) {
      continue;
    }
    const district = label(row.text, "district|dist|zila|jila");
    if (!district) {
      continue;
    }
    const original = turns.slice(0, i + 1).findLastIndex(form => {
      if (form?.role !== "user" || key(town(form.text)) !== key(town(row.text))) {
        return false;
      }
      try {
        return sourceDate(label(form.text, "date of birth|birth date|dob")) === sourceDate(value.birth?.date) &&
          sourceTime(label(form.text, "birth time|time")) === sourceTime(value.birth?.time);
      } catch {
        return false;
      }
    });
    if (original < 0 || turns.slice(original).some((turn, offset) => turn?.role === "user" &&
        (relative.test(turn.text ?? "") || correction.test(turn.text ?? "") ||
          (original + offset > index && /(?:^|\n)\s*(?:town|place|birthplace)\s*[-:]/iu.test(turn.text ?? ""))))) {
      continue;
    }
    const qualifiers = [district, label(row.text, "state"), label(row.text, "tehsil|tahsil|taluka")]
      .filter(text => text && key(text) !== key(town(row.text)));
    const place = resolve([town(row.text), ...qualifiers].join(" "));
    if (place) {
      candidates.push({ place, selection: { message_index: i, text: town(row.text),
        qualifier_sources: qualifiers.map(text => ({ message_index: i, text })) } });
    }
  }
  const points = new Set(candidates.map(row => `${row.place.latitude},${row.place.longitude}`));
  return points.size === 1 ? candidates.at(-1).selection : null;
}
