import { profileLanguageCopy } from "./profile-language.mjs";

const missingValue = (value) =>
  typeof value !== "string" ||
  !value.trim() ||
  /^(?:unknown|none|null|please update|guest|anonymous)$/iu.test(value.trim());

// Rendering consumes confirmed fields only; it never parses or invents input.
export function profileCollectionFormat(profile, language, { name, gender } = {}) {
  const fields = profile.fields ?? {};
  const missing = [
    ...(missingValue(name) ? ["name"] : []),
    ...["date", "time", "location_name"].filter((key) => missingValue(fields[key])),
    ...(!["male", "female"].includes(gender) ? ["gender"] : []),
  ];
  if (!missing.length) {
    return null;
  }
  const text = profileLanguageCopy(language);
  // Keep the original optional line on the initial full form only. Religion
  // never enters missing/required fields and cannot keep collection pending.
  return (
    text.intro +
    "\n\n" +
    [
      ...missing.map((key) => text[key] + ":"),
      ...(missing.length === 5 ? [text.religion + ":"] : []),
    ].join("\n")
  );
}
