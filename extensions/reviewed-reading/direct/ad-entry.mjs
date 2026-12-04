// Closed click-to-chat entry text is not a request to resume an old prediction.
// Quoted replies and substantive chart questions keep the normal flow.
export function isGenericAdEntry(value) {
  if (
    value.reply_to ||
    value.profile_update_status === "saved" ||
    typeof value.query !== "string"
  ) {
    return false;
  }
  const text = value.query.normalize("NFKC").trim().replace(/\s+/gu, " ");
  return (
    /^(?:hello|hi)[!. ]+can i get (?:some )?more (?:info|information) (?:on|about) this[?!. ]*$/iu.test(
      text,
    ) ||
    /^नमस्ते[!। ]+(?:क्या मुझे इस बारे में और पता चल सकता है|क्या मैं इसके बारे में और जान सकता हूँ)[?।! ]*$/u.test(
      text,
    )
  );
}
