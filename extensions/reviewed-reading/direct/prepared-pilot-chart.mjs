import { semanticSelfBirth } from "./semantic-routing.mjs";

// Intent is already owned by the LLM. Preparing the one known read-only
// calculation avoids another model choosing tools or repeating a completed save.
export async function preparePilotChart({
  value,
  intent,
  enabled,
  ready,
  execute,
  accepts,
  signal,
}) {
  if (!enabled || !ready || intent?.subject !== "self" || intent.scope !== "natal") {
    return null;
  }
  if (value.profile_update_status && value.profile_update_status !== "saved") {
    return null;
  }
  const birth =
    value.profile_update_status === "saved" ? value.birth : semanticSelfBirth(value, intent);
  if (
    ![birth?.date, birth?.time, birth?.location_name ?? birth?.place].every(
      (field) => typeof field === "string" && field.trim() && field.toLowerCase() !== "unknown",
    )
  ) {
    return null;
  }
  signal.throwIfAborted();
  try {
    const result = await execute("mcp__VedAstro__get_horoscope_predictions", {
      birth_date: birth.date,
      birth_time: birth.time,
      location_name: birth.location_name ?? birth.place,
    });
    signal.throwIfAborted();
    const content = typeof result === "string" ? result : JSON.stringify(result);
    return accepts(content) ? content : null;
  } catch {
    signal.throwIfAborted();
    return null;
  }
}
