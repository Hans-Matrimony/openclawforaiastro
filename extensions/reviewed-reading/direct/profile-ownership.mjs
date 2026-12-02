// Detect explicit user identity conflicting with a profile named for somebody
// they identify as a partner/relative. Never infer identity from assistant prose.
const words = (name) =>
  String(name ?? "")
    .normalize("NFKC")
    .toLocaleLowerCase()
    .trim()
    .split(/\s+/u);
const compatible = (a, b) => words(a)[0] === words(b)[0];
export function profileOwnershipConflict(value) {
  const stored = String(value.user_name ?? "").trim();
  if (!stored || !value.birth) return null;
  const turns = [...(value.history ?? []), { role: "user", text: value.query }].filter(
    (t) => t.role === "user" && typeof t.text === "string",
  );
  let selfName;
  for (const turn of turns) {
    if (/\b(?:example|suppose|imagine|not|wrong|incorrect|galat|nahi|nahin)\b/iu.test(turn.text))
      continue;
    const match =
      /^(?:mera\s+(?:naam|name)|my\s+name\s+is)\s+([\p{L}\p{M}][\p{L}\p{M} .'-]{0,79}?)(?=\s+(?:hai|h|hu|hoon|mai|main|mein|aur|and|bhul|yaad)\b|[,;.!?\n]|$)/iu.exec(
        turn.text.trim(),
      ) ??
      /^(?:मेरा नाम)\s+([\p{L}\p{M}][\p{L}\p{M} .'-]{0,79}?)(?=\s+(?:है|हूँ)|[,;.!?\n]|$)/u.exec(
        turn.text.trim(),
      );
    if (match) selfName = match[1].trim();
  }
  if (!selfName || compatible(selfName, stored)) return null;
  const first = words(stored)[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const named = new RegExp(`(?<![\\p{L}\\p{M}])${first}(?![\\p{L}\\p{M}])`, "iu");
  const related = turns.some(
    (t) =>
      named.test(t.text) &&
      /\b(?:uska|uski|unka|unki|partner|girlfriend|boyfriend|wife|husband|daughter|son|sister|brother|jisse|larki|ladki)\b|\bse\s+(?:pyar|pyaar)|उसका|उसकी|पत्नी|पति|प्रेमिका/u.test(
        t.text.toLowerCase(),
      ),
  );
  return related ? { claimed_self_name: selfName, stored_profile_name: stored } : null;
}
