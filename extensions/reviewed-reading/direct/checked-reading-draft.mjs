import {
  focusedReadingFallback,
  focusedReplyIssue,
  overviewAreaPlan,
} from "./focused-reading-delivery.mjs";

// Use only complete typed natal evidence. Timing, other people, remedies and
// multiple goals retain their existing writer/reviewer paths.
export function checkedReadingDraft(
  value,
  plan,
  requestPlan,
  { timingRequested, remedies = [] } = {},
) {
  const part = requestPlan?.parts?.length === 1 ? requestPlan.parts[0] : null;
  if (
    !plan ||
    !part ||
    part.capability !== "natal_outlook" ||
    part.subject !== "self" ||
    !["natal_outlook", "natal_overview"].includes(plan.scope) ||
    !["career", "finance", "money", "property", "marriage", "overview"].includes(plan.topic) ||
    timingRequested ||
    remedies.length ||
    value.profile_update_status === "saved" ||
    !["english", "hindi", "hinglish"].includes(value.language)
  ) {
    return null;
  }
  let reply;
  if (plan.scope === "natal_overview" && plan.overview_outlooks?.length >= 2) {
    // The broad overview contract calls for two complete areas. Prefer work
    // and money and keep every reason for those areas, one bubble per area.
    const priority = { career: 0, money: 1, finance: 1, marriage: 2 };
    const selected = plan.overview_outlooks
      .toSorted((a, b) => (priority[a.topic] ?? 99) - (priority[b.topic] ?? 99))
      .slice(0, 2);
    const areas = selected.map((area) =>
      focusedReadingFallback(overviewAreaPlan(plan, area), value, { requireCompleteReasons: true }),
    );
    if (areas.some((area) => !area)) {
      return null;
    }
    reply = areas.map((area) => area.replace(/\n\n/gu, " ")).join("\n\n");
  } else {
    reply = focusedReadingFallback(plan, value, { requireCompleteReasons: true });
  }
  return reply && reply.split(/\s+/u).length <= 150 && !focusedReplyIssue(reply, plan)
    ? reply
    : null;
}
