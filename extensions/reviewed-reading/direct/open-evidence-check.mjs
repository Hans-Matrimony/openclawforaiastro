// A reviewer's approval cannot create missing calculation evidence.
export function openEvidenceIssues(reply, evidence) {
  const successful = evidence.filter(({ result }) => result &&
    !["unavailable", "confirmation_required"].includes(result.status));
  const chart = successful.some(({ result }) => result.chart_factors || result.event_timing);
  const personal = /\b(?:aap(?:ke|ki|ka)|tumhar[aei]|your|aapki|aapke)\b/iu.test(reply);
  const planetary = /\b(?:saturn|jupiter|mercury|venus|rahu|ketu|shani|guru|budh|shukra|dasha|antardasha|mahadasha|kundli|chart|house|ghar)\b/iu.test(reply);
  const issues = [];
  if (personal && planetary && !chart) {
    issues.push("This reply makes a personal chart claim without a successful chart calculation. For a requested personal reading, calculate with the confirmed subject details before answering. For practical or emotional conversation, remove invented astrology and respond to the stated concern.");
  }
  const timing = successful.some(({ result }) => result.event_timing?.selected);
  if (chart && !timing && /\b20\d{2}\b/u.test(reply) &&
      /\b(?:behtar|sambhavana|chance|opportunit\w*|improv\w*|milega|milegi|hoga|hogi)\b/iu.test(reply)) {
    issues.push("No selected event window supports the dated opportunity in this reply. A dasha boundary is not an event forecast. Calculate event timing if the user asked when; otherwise explain the available factors without adding an event window.");
  }
  return issues;
}
