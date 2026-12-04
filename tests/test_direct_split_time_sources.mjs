import assert from "node:assert/strict";
import test from "node:test";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { sourceReading } from "../extensions/reviewed-reading/direct/source-engine.mjs";
import { splitTimeEvidence } from "../extensions/reviewed-reading/direct/split-time-evidence.mjs";
import { createTools } from "../extensions/reviewed-reading/direct/tools.mjs";

const user = (text) => ({ role: "user", text });
const assistant = (text) => ({ role: "assistant", text });
const selected = {
  message_index: 0,
  text: "7:15",
  period_source: { message_index: 2, text: "सायंकाळी" },
};
const history = [user("7:15मि कर"), assistant("What part of the day?"), user("सायंकाळी")];

void test('a slash clock and explicit native afternoon reach calculation without repeating time', () => {
  for (const clock of ['3/30', '3-30', '3.30', '3:30']) {
    for (const period of ['दोपहर', 'दुपार', 'দুপুর']) {
      const turns = [user(clock), assistant('Birth time, morning or evening?'), user(period)];
      const source = {message_index:0,text:clock,period_source:{message_index:2,text:period}};
      assert.equal(splitTimeEvidence(source,turns,'अब बताइए'),'3:30 PM');
      assert.equal(splitTimeEvidence(source,[...turns,user('Actually 4/30')],'अब बताइए'),null);
    }
  }
  const source = {message_index:0,text:'3/30',period_source:{message_index:2,text:'दोपहर'}};
  for (const text of ['दोपहर नहीं','शायद दोपहर','दोपहर या सुबह']) {
    assert.equal(splitTimeEvidence(source,[user('3/30'),assistant('Birth time?'),user(text)],'अब बताइए'),null);
  }
  assert.equal(splitTimeEvidence(source,[assistant('3/30'),assistant('Birth time?'),user('दोपहर')],'अब बताइए'),null);
});

void test('a standalone hour uses the user-supplied afternoon correction', () => {
  for (const text of ['dopahar', 'dopahar ka', 'No dopahar ka', 'afternoon', 'noon']) {
    const turns = [user(text), assistant('Exact ghadi ka samay?')];
    assert.equal(splitTimeEvidence({message_index:-1,text:'12',period_source:{message_index:0,text:text.includes('dopahar')?'dopahar':text}}, turns, '12'), '12:00 PM', text);
  }
  for (const text of ['dopahar nahi', 'maybe dopahar', 'My wife dopahar', 'dopahar or subah']) {
    assert.equal(splitTimeEvidence({message_index:-1,text:'12',period_source:{message_index:0,text:'dopahar'}}, [user(text)], '12'), null, text);
  }
  assert.equal(splitTimeEvidence({message_index:-1,text:'12',period_source:{message_index:0,text:'PM'}}, [user('PM')], 'My DOB is 12 August 1997'), null);
});

void test("separate explicit Marathi clock and daypart retain user provenance in either order", () => {
  assert.equal(splitTimeEvidence(selected, history, "अब बताओ"), "7:15 PM");
  assert.equal(splitTimeEvidence(selected, history, "My birth date is 5.12.1977"), "7:15 PM");
  assert.equal(
    splitTimeEvidence(
      { message_index: 2, text: "7:15", period_source: { message_index: 0, text: "सायंकाळी" } },
      [history[2], history[1], history[0]],
      "अब बताओ",
    ),
    "7:15 PM",
  );
  assert.equal(
    splitTimeEvidence(
      { ...selected, period_source: { message_index: -1, text: "morning" } },
      history.slice(0, 2),
      "morning",
    ),
    "7:15 AM",
  );
});

/** @type {Array<[string, typeof selected, typeof history, string]>} */
const invalidCases = [
  ["clock alternatives", selected, [user("7:15 or 7:45"), ...history.slice(1)], "अब बताओ"],
  ["approximate clock", selected, [user("Maybe 7:15"), ...history.slice(1)], "अब बताओ"],
  ["conflicting clock suffix", selected, [user("7:15 AM"), ...history.slice(1)], "अब बताओ"],
  ["assistant clock", selected, [assistant("7:15"), ...history.slice(1)], "अब बताओ"],
  ["assistant daypart", selected, [...history.slice(0, 2), assistant("सायंकाळी")], "अब बताओ"],
  [
    "invented period",
    { ...selected, period_source: { message_index: 2, text: "morning" } },
    history,
    "अब बताओ",
  ],
  [
    "ambiguous period",
    { ...selected, period_source: { message_index: 2, text: "AM or PM" } },
    [...history.slice(0, 2), user("AM or PM")],
    "अब बताओ",
  ],
  ["negated period", selected, [...history.slice(0, 2), user("सायंकाळी नाही")], "अब बताओ"],
  [
    "person switch",
    { ...selected, period_source: { message_index: 3, text: "सायंकाळी" } },
    [history[0], user("My wife"), history[1], history[2]],
    "अब बताओ",
  ],
  ["later clock correction", selected, [...history, user("Actually 7:45")], "अब बताओ"],
  ["current correction", selected, history, "Actually 7:45"],
  ["later period correction", selected, [...history, user("morning")], "अब बताओ"],
  ["current qualified correction", selected, history, "7:15 AM"],
  [
    "noon boundary",
    { ...selected, text: "12:15" },
    [user("12:15"), ...history.slice(1)],
    "अब बताओ",
  ],
  [
    "invalid minutes",
    { ...selected, text: "7:75" },
    [user("7:75"), ...history.slice(1)],
    "अब बताओ",
  ],
  [
    "already qualified clock",
    { ...selected, text: "7:15 AM" },
    [user("7:15 AM"), ...history.slice(1)],
    "अब बताओ",
  ],
];
for (const [name, fields, turns, query] of invalidCases) {
  void test(`split time rejects ${name}`, () =>
    assert.equal(splitTimeEvidence(fields, turns, query), null));
}

for (const subject of ["self", "other"]) {
  for (const omitFirstPeriod of [false, true]) {
    void test(`split time reaches actual calculation arguments for ${subject}; repair=${omitFirstPeriod}`, async () => {
      let calls = 0,
        readings = 0;
      const result = await openCalculationAnswer(
        {
          user_id: "919000009997",
          query:
            subject === "other"
              ? "18 October 1998, Jaipur Rajasthan India. Please continue the reading"
              : "Please continue the reading",
          history,
          birth:
            subject === "self"
              ? { date: "1998-10-18", location_name: "Jaipur Rajasthan India" }
              : null,
          language: "english",
          reply_surface: "app",
        },
        {
          env: {
            OPENROUTER_API_KEY: "test",
            ASTROFRIEND_READING_WRITER_MODEL: "test",
            ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0",
          },
          makeTools: (options) =>
            createTools({
              ...options,
              reading: async (name, args) => {
                readings++;
                assert.match(args.birth_time, /(?:7:15 PM|19:15)/);
                return sourceReading(name, args, null, { rawSource: true });
              },
            }),
          fetchImpl: async (_, options) => {
            const body = JSON.parse(options.body);
            calls++;
            if (omitFirstPeriod && calls === 2) {
              assert.equal(JSON.parse(body.messages.at(-1).content).status, "retry_arguments");
              assert.equal(
                readings,
                0,
                "A bare clock must not become AM when the user already said evening",
              );
            }
            if (calls === 1 || (omitFirstPeriod && calls === 2)) {
              return new Response(
                JSON.stringify({
                  choices: [
                    {
                      finish_reason: "tool_calls",
                      message: {
                        content: null,
                        tool_calls: [
                          {
                            id: "t",
                            type: "function",
                            function: {
                              name: "mcp__VedAstro__get_horoscope_predictions",
                              arguments: JSON.stringify({
                                subject,
                                birth_fields: {
                                  time:
                                    omitFirstPeriod && calls === 1
                                      ? {
                                          message_index: selected.message_index,
                                          text: selected.text,
                                        }
                                      : selected,
                                  ...(subject === "other"
                                    ? {
                                        date: { message_index: -1, text: "18 October 1998" },
                                        place: {
                                          message_index: -1,
                                          text: "Jaipur Rajasthan India",
                                        },
                                      }
                                    : {}),
                                },
                              }),
                            },
                          },
                        ],
                      },
                    },
                  ],
                }),
              );
            }
            assert.notEqual(JSON.parse(body.messages.at(-1).content).status, "retry_arguments");
            assert.ok(JSON.parse(body.messages.at(-1).content).chart_factors);
            return new Response(
              JSON.stringify({
                choices: [{ finish_reason: "stop", message: { content: "Here is the reading." } }],
              }),
            );
          },
        },
      );
      assert.equal(readings, 1);
      assert.ok(result.reply);
    });
  }
}
