// Recover the user's original casing when a model title-cases a copied field.
// This accepts the same literal text only, with no spelling or semantic guess.
export function userSourceText(source, selected) {
  if (typeof source !== "string" || typeof selected !== "string" || !selected.trim()) {
    return null;
  }
  const literal = selected.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const match = new RegExp(literal, "iu").exec(source);
  return match && match[0].toLowerCase() === selected.toLowerCase() ? match[0] : null;
}
