import assert from "node:assert/strict";
import test from "node:test";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";

for (const schedule of [false, true]) {
  void test(`ordinary chart evidence keeps dasha boundaries scoped to an explicit schedule: ${schedule}`, async () => {
    let calls = 0;
    const result = await openCalculationAnswer(
      {
        user_id: "synthetic_chart_period_scope",
        language: "english",
        user_gender: "male",
        query: schedule ? "What are my current dasha dates?" : "Finance",
        birth: { date: "26 March 1983", time: "12:12 PM", location_name: "Amravati Maharashtra" },
        history: [],
      },
      {
        env: {
          OPENROUTER_API_KEY: "fixture",
          ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0",
          VEDASTRO_DIRECT_FLOW: "source",
        },
        now: () => new Date("2026-12-04T12:00:00Z"),
        fetchImpl: async (_url, options) => {
          const body = JSON.parse(options.body);
          assert.match(body.messages[0].content, /call calculate_event_timing before answering/);
          const tools = body.tools.map((t) => t.function);
          assert.match(
            tools.find((t) => t.name === "calculate_event_timing").description,
            /Required calculation/,
          );
          assert.match(
            tools.find((t) => t.name.endsWith("get_horoscope_predictions")).description,
            /chart-only result/,
          );
          if (++calls === 1) {
            return Response.json({
              choices: [
                {
                  finish_reason: "tool_calls",
                  message: {
                    tool_calls: [
                      {
                        id: "chart",
                        type: "function",
                        function: {
                          name: "mcp__VedAstro__get_horoscope_predictions",
                          arguments: JSON.stringify({
                            subject: "self",
                            include_dasha_schedule: schedule,
                          }),
                        },
                      },
                    ],
                  },
                },
              ],
            });
          }
          const evidence = JSON.parse(body.messages.findLast((m) => m.role === "tool").content);
          assert.ok(evidence.chart_factors.active_periods.major.lord);
          assert.ok(evidence.chart_factors.active_periods.minor.lord);
          if (schedule) {
            assert.ok(evidence.dasha_schedule);
            assert.ok(evidence.chart_factors.active_periods.minor.to);
            assert.equal(evidence.schedule_scope, "Period schedule only, not event timing");
          } else {
            assert.equal(evidence.dasha_schedule, undefined);
            for (const period of Object.values(evidence.chart_factors.active_periods)) {
              assert.deepEqual(Object.keys(period), ["lord"]);
            }
            assert.match(evidence.period_scope, /require calculate_event_timing/);
          }
          return Response.json({
            choices: [
              {
                finish_reason: "stop",
                message: { content: "The calculated chart shows mixed financial factors." },
              },
            ],
          });
        },
      },
    );
    assert.equal(calls, 2);
    assert.deepEqual(result.answer_reading_tools, ["get_horoscope_predictions"]);
  });
}
