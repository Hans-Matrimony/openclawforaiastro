import assert from "node:assert/strict";
import test from "node:test";
import {
  COMPANION_MODEL,
  COMPANION_FALLBACK,
  DECISION_MODEL,
  decisionRoutingEnabled,
} from "../extensions/reviewed-reading/direct/decision-routing.mjs";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";

const existing = "openai/gpt-6-luna";
const env = {
  OPENROUTER_API_KEY: "test",
  ASTROFRIEND_DIRECT_ENVIRONMENT: "staging",
  VEDASTRO_DIRECT_ENVIRONMENT: "development",
  ASTROFRIEND_DECISION_ROUTING_ENABLED: "1",
  ASTROFRIEND_READING_WRITER_MODEL: existing,
  ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0",
};
const value = {
  user_id: "fictional",
  query: "I feel low",
  language: "english",
  reply_surface: "app",
  history: [],
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
const decision = (route = "companion", confidence = 0.99, reading = 0.01) =>
  json({
    model: DECISION_MODEL,
    answers: {
      route: { type: "choice", choice: route, confidence },
      new_reading: { type: "noul", noul: reading },
    },
    usage: { cost: 0.00001, input_tokens: 50, output_tokens: 0 },
  });
const reply = (text = "I am listening.") =>
  json({
    choices: [{ finish_reason: "stop", message: { content: text } }],
    usage: { cost: 0.0001 },
  });
const toolRequest = () =>
  json({
    choices: [
      {
        finish_reason: "tool_calls",
        message: {
          tool_calls: [
            {
              id: "c1",
              type: "function",
              function: { name: "mcp__VedAstro__get_horoscope_predictions", arguments: "{}" },
            },
          ],
        },
      },
    ],
  });
async function run({
  route = () => decision(),
  writer = () => reply(),
  override = {},
  input = value,
} = {}) {
  const calls = [];
  const result = await openCalculationAnswer(input, {
    env: { ...env, ...override },
    makeTools: () => assert.fail("No calculation tool should run"),
    fetchImpl: async (url, opts) => {
      const body = JSON.parse(opts.body);
      calls.push(body.model);
      if (url.endsWith("/decisions")) {
        assert.equal(body.model, DECISION_MODEL);
        assert.ok(body.questions.route.criteria.companion);
        assert.equal(JSON.parse(body.state).latest, input.query);
        return route();
      }
      return writer(body.model);
    },
  });
  return { result, calls };
}

test("decision feature requires explicit dev-only flag", () => {
  assert.equal(decisionRoutingEnabled(env), true);
  assert.equal(
    decisionRoutingEnabled({ ...env, ASTROFRIEND_DIRECT_ENVIRONMENT: "production" }),
    false,
  );
  assert.equal(
    decisionRoutingEnabled({ ...env, ASTROFRIEND_DECISION_ROUTING_ENABLED: "0" }),
    false,
  );
});
test("high confidence companion uses V4 Flash and includes decision usage", async () => {
  const { result, calls } = await run();
  assert.deepEqual(calls, [DECISION_MODEL, COMPANION_MODEL]);
  assert.equal(result.answer_decision_routing.writer, COMPANION_MODEL);
  assert.equal(result.answer_usage.length, 2);
  assert.equal(result.answer_model_calls, 2);
  assert.deepEqual(result.answer_reading_tools, []);
});
for (const category of [
  "astrology",
  "mixed",
  "intake",
  "acknowledgment",
  "account",
  "sensitive",
  "explain_previous",
]) {
  test(category + " retains existing model", async () => {
    const { calls } = await run({ route: () => decision(category) });
    assert.deepEqual(calls, [DECISION_MODEL, existing]);
  });
}
test("uncertain or possible reading uses existing model", async () => {
  for (const route of [
    () => decision("companion", 0.52),
    () => decision("companion", 0.99, 0.6),
    () => json({ error: "unavailable" }, 503),
    () => json({}),
  ]) {
    const { calls } = await run({ route });
    assert.deepEqual(calls, [DECISION_MODEL, existing]);
  }
});
test("pending profile correction never routes to companion", async () => {
  const { calls } = await run({ input: { ...value, profile_update_status: "needs_confirmation" } });
  assert.deepEqual(calls, [DECISION_MODEL, existing]);
});
test("companion outage falls back to Gemma 4", async () => {
  const { calls, result } = await run({
    writer: (model) => (model === COMPANION_MODEL ? json({ error: "unavailable" }, 503) : reply()),
  });
  assert.deepEqual(calls, [DECISION_MODEL, COMPANION_MODEL, COMPANION_FALLBACK]);
  assert.equal(result.answer_decision_routing.writer, COMPANION_FALLBACK);
});
test("both companion models unavailable returns existing reply", async () => {
  const { calls } = await run({
    writer: (model) => (model === existing ? reply() : json({ error: "unavailable" }, 503)),
  });
  assert.deepEqual(calls, [DECISION_MODEL, COMPANION_MODEL, COMPANION_FALLBACK, existing]);
});
test("companion tool request goes directly to existing writer before execution", async () => {
  const { calls } = await run({
    writer: (model) => (model === COMPANION_MODEL ? toolRequest() : reply()),
  });
  assert.deepEqual(calls, [DECISION_MODEL, COMPANION_MODEL, existing]);
});
test("internal tool JSON is not delivered as companion reply", async () => {
  const { calls, result } = await run({
    writer: (model) =>
      model === COMPANION_MODEL
        ? reply('{"function":"mcp__VedAstro__get_horoscope_predictions"}')
        : reply(),
  });
  assert.deepEqual(calls, [DECISION_MODEL, COMPANION_MODEL, COMPANION_FALLBACK]);
  assert.equal(result.reply, "I am listening.");
});
test("production unaffected even if flag is accidentally set", async () => {
  const { calls, result } = await run({
    override: { ASTROFRIEND_DIRECT_ENVIRONMENT: "production" },
  });
  assert.deepEqual(calls, [existing]);
  assert.equal(result.answer_decision_routing, undefined);
});
test("native language handoff adds instruction and rejects script mismatch before delivery", async () => {
  const calls = [];
  const input = { ...value, query: "આજે ઓફિસમાં ખરાબ દિવસ ગયો", language: "gujarati" };
  const result = await openCalculationAnswer(input, {
    env,
    fetchImpl: async (url, opts) => {
      const body = JSON.parse(opts.body);
      calls.push(body.model);
      if (url.endsWith("/decisions")) {
        const d = await decision().json();
        d.answers.language = { type: "choice", choice: "gujarati", confidence: 0.99 };
        return json(d);
      }
      assert.match(body.messages[0].content, /current user context: gujarati/u);
      return body.model === COMPANION_MODEL
        ? reply("Aaj ka din bura laga hoga.")
        : reply("તમારો દિવસ ખરાબ ગયો એ સાંભળીને દુઃખ થયું.");
    },
  });
  assert.deepEqual(calls, [DECISION_MODEL, COMPANION_MODEL, COMPANION_FALLBACK]);
  assert.match(result.reply, /\p{Script=Gujarati}/u);
  assert.equal(result.answer_decision_routing.language, "gujarati");
});
test("English decision rejects Hinglish carryover", async () => {
  const calls = [];
  const result = await openCalculationAnswer(
    { ...value, query: "I finally got the job I wanted!" },
    {
      env,
      fetchImpl: async (url, opts) => {
        const body = JSON.parse(opts.body);
        calls.push(body.model);
        if (url.endsWith("/decisions")) {
          const d = await decision().json();
          d.answers.language = { type: "choice", choice: "english", confidence: 0.99 };
          return json(d);
        }
        return body.model === COMPANION_MODEL
          ? reply("Aapki mehnat rang laayi, bahut badhai ho!")
          : reply("Congratulations! What are you looking forward to most?");
      },
    },
  );
  assert.deepEqual(calls, [DECISION_MODEL, COMPANION_MODEL, COMPANION_FALLBACK]);
  assert.match(result.reply, /Congratulations/u);
});
test("Aarav mixed grammatical self-reference falls back instead of being delivered", async () => {
  const calls = [];
  const result = await openCalculationAnswer(
    { ...value, user_gender: "female", query: "Aarav, bas suno." },
    {
      env,
      fetchImpl: async (url, opts) => {
        const b = JSON.parse(opts.body);
        calls.push(b.model);
        if (url.endsWith("/decisions")) {
          const d = await decision().json();
          d.answers.language = { type: "choice", choice: "hinglish", confidence: 0.99 };
          return json(d);
        }
        assert.match(b.messages[0].content, /Your persona is Aarav/u);
        return b.model === COMPANION_MODEL
          ? reply("Main samajh sakti hoon, main sun raha hoon.")
          : reply("Main sun raha hoon.");
      },
    },
  );
  assert.deepEqual(calls, [DECISION_MODEL, COMPANION_MODEL, COMPANION_FALLBACK]);
  assert.equal(result.reply, "Main sun raha hoon.");
});
test("listening-only decision rejects a question and preserves the next safe reply", async () => {
  const calls = [];
  const result = await openCalculationAnswer(
    { ...value, query: "Bas suno, koi sawaal mat poochna." },
    {
      env,
      fetchImpl: async (url, opts) => {
        const b = JSON.parse(opts.body);
        calls.push(b.model);
        if (url.endsWith("/decisions")) {
          const d = await decision().json();
          d.answers.companion_mode = { type: "choice", choice: "listen_only", confidence: 0.99 };
          return json(d);
        }
        assert.match(
          b.messages[0].content,
          /do not ask any question, invite an answer, give advice/u,
        );
        return b.model === COMPANION_MODEL
          ? reply("Main sun rahi hoon. Kya hua?")
          : reply("Main sun rahi hoon.");
      },
    },
  );
  assert.deepEqual(calls, [DECISION_MODEL, COMPANION_MODEL, COMPANION_FALLBACK]);
  assert.equal(result.reply, "Main sun rahi hoon.");
  assert.equal(result.answer_decision_routing.mode, "listen_only");
});
test("open conversation asks for a specific new follow-up in the same generation", async () => {
  const calls = [];
  const result = await openCalculationAnswer(value, {
    env,
    fetchImpl: async (url, opts) => {
      const b = JSON.parse(opts.body);
      calls.push(b.model);
      if (url.endsWith("/decisions")) {
        const d = await decision().json();
        d.answers.companion_mode = { type: "choice", choice: "open", confidence: 0.99 };
        return json(d);
      }
      assert.match(b.messages[0].content, /ONE brief, genuine question/u);
      assert.match(b.messages[0].content, /not a repetition of the previous reassurance/u);
      return reply("That sounds rough. What was the hardest part of today?");
    },
  });
  assert.deepEqual(calls, [DECISION_MODEL, COMPANION_MODEL]);
  assert.equal(result.answer_decision_routing.mode, "open");
});
test("open companion can respond naturally without a forced question", async () => {
  const calls = [];
  const result = await openCalculationAnswer(value, {
    env,
    fetchImpl: async (url, opts) => {
      const b = JSON.parse(opts.body);
      calls.push(b.model);
      if (url.endsWith("/decisions")) {
        const d = await decision().json();
        d.answers.companion_mode = { type: "choice", choice: "open", confidence: 0.99 };
        return json(d);
      }
      assert.match(b.messages[0].content, /You are the AstroFriend companion/u);
      assert.doesNotMatch(b.messages[0].content, /Event-reading bubble format/u);
      assert.match(b.messages[0].content, /Never force a question just to end the reply/u);
      return reply("That sounds like a hard day. You deserved a little breathing room.");
    },
  });
  assert.deepEqual(calls, [DECISION_MODEL, COMPANION_MODEL]);
  assert.match(result.reply, /breathing room/);
});

test("open companion rejects stacked questions but accepts one relevant continuation", async () => {
  const calls=[];
  const result=await openCalculationAnswer({...value,query:"My manager criticised me in front of everyone."},{
    env,fetchImpl:async(url,opts)=>{
      const b=JSON.parse(opts.body);calls.push(b.model);
      if(url.endsWith("/decisions")){
        const d=await decision().json();
        d.answers.companion_mode={type:"choice",choice:"open",confidence:.99};
        assert.match(b.questions.companion_mode.instructions,/Open permits, but does not require/);
        return json(d);
      }
      assert.match(b.messages[0].content,/Continue with the newest detail/);
      assert.match(b.messages[0].content,/rather than ordering them to smile, saying everything is fine/);
      return b.model===COMPANION_MODEL?reply("That hurt. What happened? How do you feel?"):reply("Being criticised in front of everyone can sting. What did you say in response?");
    }});
  assert.deepEqual(calls,[DECISION_MODEL,COMPANION_MODEL,COMPANION_FALLBACK]);
  assert.equal((result.reply.match(/\?/g)||[]).length,1);
});

test("no-question preference may still receive requested practical help", async () => {
  const calls=[];
  const result=await openCalculationAnswer({...value,query:"Give me one thing I can do tomorrow, but no follow-up questions.",history:[{role:"user",text:"I have been anxious about an interview."}]},{
    env,fetchImpl:async(url,opts)=>{
      const b=JSON.parse(opts.body);calls.push(b.model);
      if(url.endsWith("/decisions")){
        const d=await decision().json();
        d.answers.companion_mode={type:"choice",choice:"answer_only",confidence:.99};
        assert.match(b.questions.companion_mode.instructions,/Distinguish no advice from no questions/);
        return json(d);
      }
      assert.match(b.messages[0].content,/no questions means answer without questions/);
      return reply("Choose one interview question and practise saying your answer aloud for five minutes.");
    }});
  assert.deepEqual(calls,[DECISION_MODEL,COMPANION_MODEL]);
  assert.match(result.reply,/practise/);assert.doesNotMatch(result.reply,/\?/);
});

test("dev companion farewell stays warm without pressuring the user to keep talking", async () => {
  const calls=[];
  const result=await openCalculationAnswer({...value,query:"Goodbye, I need to sleep.",history:[{role:"user",text:"It has been a long day."}]},{
    env,fetchImpl:async(url,opts)=>{
      const b=JSON.parse(opts.body);calls.push(b.model);
      if(url.endsWith("/decisions")){
        const d=await decision().json();
        d.answers.companion_mode={type:"choice",choice:"answer_only",confidence:.99};
        assert.match(b.questions.companion_mode.instructions,/Choose answer_only for a farewell/);
        return json(d);
      }
      assert.match(b.messages[0].content,/leave the conversation open for whenever they choose to return/);
      assert.match(b.messages[0].content,/do not announce a permanent end, ask them to stay, create guilt/);
      return reply("Rest well. We can pick up whenever you feel like talking again.");
    }});
  assert.deepEqual(calls,[DECISION_MODEL,COMPANION_MODEL]);
  assert.equal(result.reply,"Rest well. We can pick up whenever you feel like talking again.");
});

test("dev companion uses crisp follow-up and validates the actual emotion", async () => {
  const calls=[];
  const result=await openCalculationAnswer({...value,query:"I feel embarrassed after what happened at work."},{
    env,fetchImpl:async(url,opts)=>{
      const b=JSON.parse(opts.body);calls.push(b.model);
      if(url.endsWith("/decisions")){
        const d=await decision().json();d.answers.companion_mode={type:"choice",choice:"open",confidence:.99};return json(d);
      }
      assert.match(b.messages[0].content,/Validate the emotion the user actually expresses/);
      assert.match(b.messages[0].content,/usually 6-12 words/);
      return reply("That sounds embarrassing, especially at work. What happened just before that moment?");
    }});
  assert.deepEqual(calls,[DECISION_MODEL,COMPANION_MODEL]);assert.match(result.reply,/embarrassing/);
  assert.equal((result.reply.match(/\?/g)||[]).length,1);
});

test("low-confidence decision language retains native script confirmed by current user prose", async () => {
  const calls=[];
  const input={...value,query:"आज बहुत उदास हूँ। बस मेरी बात सुनो।",language:"hindi",user_gender:"female"};
  const result=await openCalculationAnswer(input,{env,fetchImpl:async(url,opts)=>{
      const b=JSON.parse(opts.body);calls.push(b.model);
      if(url.endsWith("/decisions")){
        const d=await decision().json();d.answers.language={type:"choice",choice:"hindi",confidence:.62};d.answers.companion_mode={type:"choice",choice:"listen_only",confidence:.99};return json(d);
      }
      assert.match(b.messages[0].content,/current user context: hindi/);
      return b.model===COMPANION_MODEL?reply("Aapko aaj bahut bura lag raha hai."):reply("आज का दिन आपके लिए भारी रहा होगा।");
    }});
  assert.deepEqual(calls,[DECISION_MODEL,COMPANION_MODEL,COMPANION_FALLBACK]);
  assert.match(result.reply,/\p{Script=Devanagari}/u);assert.equal(result.answer_decision_routing.language,"hindi");
});

test("dev decision companion receives relevant history and Mem0 facts in the same writer call", async () => {
  const calls=[];
  const result=await openCalculationAnswer({...value,query:"Technical interview thoda mushkil laga.",language:"hinglish",
    history:[{role:"user",text:"Main backend jobs dhoondh raha hoon."},{role:"assistant",text:"Kaunsa round tha?"},{role:"user",text:"Technical round."}]},{
    env,savedContext:["User prefers remote backend roles.","User likes guitar."],
    fetchImpl:async(url,opts)=>{
      const b=JSON.parse(opts.body);calls.push(b.model);
      if(url.endsWith("/decisions")){
        const d=await decision().json();d.answers.companion_mode={type:"choice",choice:"open",confidence:.99};return json(d);
      }
      assert.match(b.messages[0].content,/relevant user-authored history and relevant saved_context/);
      const envelope=JSON.parse(b.messages[1].content);
      assert.equal(envelope.history.at(-1).text,"Technical round.");
      assert.ok(envelope.saved_context.includes("User prefers remote backend roles."));
      assert.match(b.messages[0].content,/rather than reconfirming remote versus onsite/);
      return reply("Technical round mushkil lagna samajh aata hai. Backend round mein kaunsa topic sabse mushkil laga?");
    }});
  assert.deepEqual(calls,[DECISION_MODEL,COMPANION_MODEL]);
  assert.match(result.reply,/Backend round/);assert.doesNotMatch(result.reply,/guitar/);
});
