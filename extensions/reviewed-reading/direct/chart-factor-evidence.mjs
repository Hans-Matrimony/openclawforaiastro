// Only calculated fields are evidence. Exclude tool instructions, profile
// identifiers and topic forecasts from an open-ended chart-factor question.
export function chartFactorEvidence(results) {
  const packets = [];
  for (const result of results) {
    try {
      let row = typeof result === "string" ? JSON.parse(result) : result;
      if (row.content) {
        row = JSON.parse(row.content.find((item) => item.type === "text")?.text ?? "{}");
      }
      const chart = row.birth_chart;
      if (!chart?.ascendant || !Array.isArray(chart.planets) || !chart.planets.length) continue;
      packets.push({
        ascendant: chart.ascendant,
        planets: chart.planets,
        house_strengths: chart.ashtakavarga_house_bindus ?? {},
        active_periods: {
          major: row.dasha?.current_mahadasha ?? null,
          minor: row.dasha?.current_antardasha ?? null,
        },
      });
    } catch {
      // An invalid tool result must never become evidence.
    }
  }
  if (!packets.length || new Set(packets.map((packet) => JSON.stringify(packet))).size !== 1)
    return null;
  return packets[0];
}
