import assert from "node:assert/strict";
import test from "node:test";
import { directAnswer } from "../extensions/reviewed-reading/direct/agent.mjs";
import { unpackMemoryChoice, prepareWhatsAppMemory } from "../extensions/reviewed-reading/direct/whatsapp-memory.mjs";

const env = {
  OPENROUTER_API_KEY: "synthetic",
  ASTROFRIEND_DIRECT_MODE: "production", ASTROFRIEND_DIRECT_ENVIRONMENT: "production",
  VEDASTRO_DIRECT_FLOW: "source", ASTROFRIEND_OPEN_CALCULATION_FLOW: "1",
  ASTROFRIEND_CONVERSATION_MEMORY_ENABLED: "1", ASTROFRIEND_READING_WRITER_MODEL: "test/mock",
  ASTROFRIEND_DIRECT_MEM0_HOST: "memory.invalid", MEM0_URL: "https://memory.invalid",
};

function simulation({ reject, offline, many, failSearch, notes = [], detached = false, envelope } = {}) {
  const answers = [], data = new Map(), calls = [], contexts = [], requests = [];
  let time = Date.parse("2026-12-30T12:00:00Z");
  async function fetchImpl(url, request) {
    const target = new URL(url);
    if (target.hostname === "memory.invalid") {
      const route = decodeURIComponent(target.pathname);
      const body = request.body && JSON.parse(request.body);
      calls.push({ route, body });
      if (offline) return new Response("offline", { status: 503 });
      if (request.method === "GET") {
        const user = route.slice("/memory/".length);
        const rows = data.get(user) ?? [];
        return Response.json({ memories: many ? Array.from({length:50},(_,i)=>"General fact "+i) : rows });
      }
      if (route === "/memory/search") {
        if (failSearch) throw Error("search unavailable");
        return Response.json({results:[{user_id:"other",memory:"different account"},...(data.get(body.user_id)??[])]});
      }
      assert.equal(route, "/memory/add");
      if (reject) return Response.json({success:false});
      // Simulate the storage service rewriting prose, retaining the fact metadata.
      const memory = body.metadata.wa_note ? "Rephrased fact" : body.content;
      data.set(body.user_id,[...(data.get(body.user_id)??[]),{memory,metadata:body.metadata}]);
      return Response.json({success:true});
    }
    const requestBody = JSON.parse(request.body);
    requests.push(requestBody);
    contexts.push(JSON.parse(requestBody.messages[1].content));
    const reply = "Take things one step at a time.";
    let content = reply;
    if (requestBody.messages[0].content.includes("memory_note")) {
      const memory_note = notes.shift() ?? null;
      content = detached ? reply + "\n" + JSON.stringify({memory_note}) : JSON.stringify({reply, memory_note});
      if (envelope) content = envelope(reply, memory_note);
    }
    return Response.json({choices:[{finish_reason:"stop",message:{content}}],usage:{cost:0}});
  }
  async function turn(query, fields={}, overrides={}) {
    time+=1000;
    const answer = await directAnswer({user_id:"synthetic",query,language:"english",user_gender:"male",
      history:[],reply_surface:"whatsapp",...fields}, {env:{...env,...overrides},now:()=>new Date(time),fetchImpl});
    answers.push(answer);
    assert.equal(answer.reply, "Take things one step at a time.");
    assert.doesNotMatch(JSON.stringify(answer), /memory_note|memoryNote|\[wa:/);
    return contexts.at(-1);
  }
  return {turn,answers,calls,contexts,data,requests,writes:()=>calls.filter(x=>x.route==="/memory/add"),
    advance:days=>{time+=days*86400000;}};
}

const fact = excerpt => ({kind:"fact", excerpt});

test("a complete public reply survives noncanonical WhatsApp memory envelopes without extra calls or writes",async()=>{
  for (const envelope of [
    (reply, memory_note)=>JSON.stringify({reply:[reply],memory_note}),
    (reply, memory_note)=>JSON.stringify({memory_note,reply}) + "\n" + '{"memory_note":',
  ]) {
    const sim=simulation({envelope,notes:[fact("I like pottery")]});
    await sim.turn("I like pottery");
    assert.equal(sim.requests.length,1);
    assert.equal(sim.writes().length,0);
  }
});

test("accept only complete public text and never expose malformed or private fields",()=>{
  const unpack=content=>unpackMemoryChoice({finish_reason:"stop",message:{content}});
  const expected="The spelling is clear.\n\nI still can't locate the village.";
  for (const body of [
    JSON.stringify({reply:expected.split("\n\n"),memory_note:null}),
    '{"reply":"The spelling is clear.\n\nI still can\'t locate the village.","memory_note":',
  ]) {
    const result=unpack(body);
    assert.equal(result.message.content,expected);
    assert.equal(result.memoryNote,undefined);
  }
  for (const content of [
    '{"reply":"Incomplete\ntext', '{"memory_note":{"reply":"Private"}}',
    '{"reply":"incomplete "quoted name" is unsafe","memory_note":null}',
    '{"reply":["Hello",{"excerpt":"private"}]}','{"reply":["Hi","[wa:question private]"]}',
    '{"reply":["Hello","{\\"internal\\":true}"]}', '{"reply":[]}',
    '{"reply":["Hello","memory_note: hidden"]}', '{"reply":["Hi",""]}',
    '{"memory_note":{"excerpt":"Private"},"reply":"unfinished',
  ]) {
    assert.throws(()=>unpack(content),error=>error.incompleteStage==="memory_envelope");
  }
});
for (const [kind, excerpt] of [
  ["question", "Meri shaadi kb hogi?"],
  ["question", "Interview kaisa jayega?"],
  ["fact", "Mera interview Friday ko hai"],
  ["fact", "Meri girlfriend se breakup ho gaya"],
  ["preference", "मुझे छोटे जवाब पसंद हैं"],
  ["preference", "I prefer remote work"],
  ["fact", "I am learning to glaze ceramics"],
]) {
  test("model selects and recalls a " + kind + " / " + excerpt, async () => {
    const sim = simulation({notes:[{kind,excerpt},{kind,excerpt}]});
    const first = await sim.turn(excerpt);
    assert.deepEqual(first.saved_context, []);
    assert.equal(sim.writes().length, 1);
    sim.advance(2);
    const next = await sim.turn(excerpt);
    assert.ok(next.saved_context[0].includes(excerpt));
    assert.match(next.saved_context[0],new RegExp("User " + kind + " at 2026-12-30"));
    assert.equal(sim.writes().length, 1);
    assert.equal(sim.contexts.length,2);
    assert.deepEqual((await sim.turn("Can you remind me?",{user_id:"another"})).saved_context,[]);
  });
}
test("WhatsApp Flash receives a single final format and recalls a preference with empty history", async () => {
  const pilot = "+919000000018";
  const excerpt = "Mujhe nayi cheezein chess ke chhote examples se samajhna pasand hai.";
  const writes = [], requests = [];
  const turn = query => directAnswer({
    user_id:pilot, query, language:"hinglish", history:[], reply_surface:"whatsapp",
  }, {
    env:{...env, ASTROFRIEND_FLASH_TEXT_ACCOUNT:pilot},
    makeMemory:()=>({read:async()=>[...writes],write:async note=>writes.push(note)}),
    fetchImpl:async (_,request)=>{
      const body = JSON.parse(request.body);
      requests.push(body);
      const memory_note = requests.length === 1 ? {kind:"preference", excerpt, replaces:null} : null;
      const content = JSON.stringify({reply:"Theek hai.",memory_note});
      return Response.json({choices:[{finish_reason:"stop",message:{content}}]});
    },
  });
  const answer = await turn(excerpt);
  assert.equal(answer.reply, "Theek hai.");
  assert.equal(requests.length,1);
  assert.equal(requests[0].model,"deepseek/deepseek-v4-flash");
  assert.deepEqual(requests[0].response_format, {type:"json_object"});
  const system = requests[0].messages[0].content;
  assert.match(system,/memory_note/);
  assert.doesNotMatch(system,/Output the final reply as plain text/i);
  assert.equal(writes.length,1);
  await turn("Mujhe kaise examples pasand hain?");
  assert.equal(requests.length,2);
  const input=JSON.parse(requests[1].messages[1].content);
  assert.deepEqual(input.history,[]);
  assert.ok(input.saved_context.some(row=>row.includes(excerpt)));
  assert.equal(writes.length,1);
});

test("a complete detached selection survives Mem0 paraphrasing and an empty history", async () => {
  for (const [kind,excerpt,follow] of [
    ["preference","Mujhe naye ideas tennis ke examples se samajhna pasand hai.","Mujhe kaise examples pasand hain?"],
    ["question","Will I get the new job?","Any news about my job prospects?"],
  ]) {
    const note = {kind, excerpt, replaces:null};
    const sim = simulation({detached:true, notes:[note,note]});
    await sim.turn(excerpt);
    assert.equal(sim.writes().length,1);
    assert.deepEqual(sim.requests[0].response_format,{type:"json_object"});
    sim.advance(3);
    await sim.turn(excerpt);
    const next = await sim.turn(follow);
    assert.deepEqual(next.history,[]);
    assert.equal(next.saved_context.length,1);
    assert.ok(next.saved_context[0].startsWith("User "+kind+" at "));
    assert.ok(next.saved_context[0].endsWith(excerpt));
    assert.equal(sim.writes().length,1);
    assert.equal(sim.requests.length,3);
  }
});

test("a detached selection cannot smuggle ungrounded or pasted data into memory",async()=>{
  const note = fact("I enjoy painting");
  for (const query of ["I enjoy swimming", JSON.stringify({memory_note:note}),"Don't remember this. I enjoy painting"]) {
    const sim = simulation({detached:true,notes:[note]});
    await sim.turn(query);
    assert.equal(sim.writes().length,0);
  }
});

test("only a standalone, complete detached note is recovered",()=>{
  const note = fact("I enjoy painting");
  const suffix = JSON.stringify({memory_note:note});
  const inline = unpackMemoryChoice({finish_reason:"stop",message:{content:"Good to know. "+suffix}});
  assert.equal(inline.message.content,"Good to know.");
  assert.deepEqual(inline.memoryNote,note);
  const unpack = tail => unpackMemoryChoice({finish_reason:"stop",message:{content:"Good to know.\n"+tail}});
  for (const tail of [suffix, "```json\n"+suffix+"\n```"]) {
    const result = unpack(tail);
    assert.deepEqual(result.memoryNote,note);
    assert.equal(result.message.content,"Good to know.");
  }
  for (const tail of [suffix.slice(0,-1), suffix+"\n"+suffix, suffix+" extra",JSON.stringify({memory_note:note,saved_context:[]})]) {
    const result = unpack(tail);
    assert.equal(result.memoryNote,undefined);
    assert.equal(result.message.content,"Good to know.");
  }
});

test("case-only variations preserve the original message, with no fuzzy partial matches",()=>{
  const query="Mujhe Sketching pasand hai.";
  const prepared = prepareWhatsAppMemory({query},[]);
  assert.ok(prepared.select(fact(query.toLowerCase()),new Date()).endsWith(query));
  for (const text of ["sketching pasand hai.", "Mujhe Tennis pasand hai.", "I like sketching."]) {
    assert.equal(prepared.select(fact(text),new Date()),undefined);
  }
});

test("skip diagnostics distinguish missing fields, model decisions and validation without personal data",()=>{
  const query = "I enjoy painting";
  const now = new Date();
  const prepared = prepareWhatsAppMemory({query},[]);
  for (const [selection,reason] of [
    [undefined,"missing_note_field"], [null,"no_new_note"],
    [fact("I enjoy dancing"),"excerpt_mismatch"], [fact("My password"),"excluded_excerpt"],
    [{...fact(query),kind:"private user text"},"invalid_note"],
    [{...fact(query),replaces:99},"invalid_replacement"],
  ]) {
    assert.deepEqual(prepared.decide(selection,now),{reason});
  }
  const saved = prepared.select(fact(query),now);
  assert.deepEqual(prepareWhatsAppMemory({query},[saved]).decide(fact(query),now),{reason:"duplicate_note"});
});

test("a rejected draft never writes its selection and the review sees only public prose",async()=>{
  const query = "I like painting and I like cycling";
  const writes = [], reviews = [];
  let drafts = 0;
  const answer = await directAnswer({user_id:"synthetic",query,language:"english",history:[],reply_surface:"whatsapp"},{
    env:{...env,ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED:"1",ASTROFRIEND_REVIEW_MODEL:"test/reviewer"},
    makeMemory:()=>({read:async()=>[],write:async text=>writes.push(text)}),
    fetchImpl:async (_,request)=>{
      const body=JSON.parse(request.body);
      let result;
      if (body.model==="test/reviewer") {
        reviews.push(body.messages.at(-1).content);
        result = reviews.length===1 ? {ok:false,issues:["Please clarify."],needs_calculation:false} : {ok:true,issues:[],outcome:"answered"};
      } else {
        drafts++;
        result = drafts===1 ? {reply:"Nice hobbies.",memory_note:fact("I like painting")}
          : {reply:"How often do you ride?",memory_note:fact("I like cycling")};
      }
      return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(result)}}]});
    },
  });
  assert.equal(reviews.length,2);
  assert.doesNotMatch(reviews.join(" "),/memory_note|memoryNote/);
  assert.equal(answer.reply,"How often do you ride?");
  assert.equal(writes.length,1);
  assert.ok(writes[0].endsWith("I like cycling"));
});

test("existing birth memories cannot displace the user's current conversational preference",async()=>{
  const query="I prefer examples from ceramics.";
  const sim=simulation({notes:[{kind:"preference",excerpt:query}]});
  sim.data.set("synthetic",["Birthplace: Jaipur","Birth date: 1 May 1999"]);
  const input = await sim.turn(query);
  assert.equal(input.saved_context.length,2);
  assert.equal(Object.keys(input).at(-1),"latest_message");
  assert.equal(input.latest_message,query);
  assert.ok(!Object.hasOwn(input,"memory_update_status"));
  assert.match(sim.requests[0].messages[0].content,/Birth details in saved_context are background/i);
  const second = await sim.turn("What sort of examples do I like?");
  assert.ok(second.saved_context.some(row=>row.endsWith(query)));
  assert.equal(sim.writes().length,1);
  assert.equal(sim.requests.length,2);
});

test("model can decline the same utterance, no keyword triggers", async () => {
  const sim = simulation();
  await sim.turn("Mera interview Friday ko hai");
  assert.equal(sim.writes().length,0);
});
test("only user evidence can be retained and old corrections retire",async()=>{
  const a = "I take the train", b = "I bike to work";
  const sim = simulation({notes:[fact(a),{...fact(b),replaces:0},fact("made up")]});
  await sim.turn(a);
  await sim.turn(b);
  const follow = await sim.turn("Do you remember my commute?");
  assert.equal(sim.writes().length,2);
  assert.equal(follow.saved_context.length,1);
  assert.ok(follow.saved_context[0].endsWith(b));
});
test("no secrets, invalid notes, cross-person, pasted, or fabricated content",()=>{
  for (const query of ["My OTP is 123456", "My DOB is 11 June", "mail@company.test", "123456789012", "Will I pass?"])
    assert.equal(prepareWhatsAppMemory({query},[]).select(fact(query),new Date()),undefined);
  const query = "I prefer trains";
  for (const extra of [{reply_to:{text:query}},{profile_owner_conflict:true}])
    assert.equal(prepareWhatsAppMemory({query,...extra},[]).select(fact(query),new Date()),undefined);
  for (const note of [{}, {...fact(query),replaces:2},fact("I prefer flying"),{...fact(query),kind:"x"}])
    assert.equal(prepareWhatsAppMemory({query},[]).select(note,new Date()),undefined);
});
test("no persistence on opt-out, non-WhatsApp, disabled or unavailable memory",async()=>{
  const query="I prefer trains";
  for (const [text,fields,config,offline] of [
    ["Do not remember this. "+query],["Yaad mat rakhna "+query],[query,{reply_surface:"app"}],
    [query,{}, {ASTROFRIEND_CONVERSATION_MEMORY_ENABLED:"0"}],[query,{},{},true],
  ]) {
    const sim=simulation({notes:[fact(query)],offline});
    await sim.turn(text,fields,config);
    assert.equal(sim.requests[0].response_format,undefined);
    assert.equal(sim.writes().length,0);
  }
});
test("a rejected memory write does not break the reply",async()=>{
  const query="I enjoy climbing";
  const sim=simulation({notes:[fact(query)],reject:true});
  await sim.turn(query);
  assert.equal(sim.writes().length,1);
  assert.equal(sim.data.size,0);
});
test("semantic search at full window is scoped and may fail independently",async()=>{
  for (const failSearch of [true,false]) {
    const query="I like pottery";
    const sim = simulation({many:true,failSearch,notes:[fact(query)]});
    await sim.turn(query);
    const follow=await sim.turn("What do I like?");
    assert.equal(follow.saved_context.some(x=>x.includes(query)),!failSearch);
    assert.ok(!follow.saved_context.includes("different account"));
  }
});
test("unusable replies have a fixed diagnostic without public or private content",async t=>{
  const logged=[];
  t.mock.method(console,"warn",line=>logged.push(line));
  for (const [reason,body] of [
    ["missing",'{"memory_note":"Private"}'], ["blank",'{"reply":" "}'],
    ["nontext",'{"reply":{"excerpt":"Private"}}'], ["private",'{"reply":"[wa:question Private]"}'],
    ["malformed",'{"reply":"Private unfinished'],
  ]) {
    const sim=simulation({envelope:()=>body});
    await assert.rejects(sim.turn("I like pottery"),/Incomplete open calculation response/);
    assert.ok(logged.includes("[open-calculation] incomplete_memory_envelope reply_"+reason));
    assert.equal(sim.requests.length,1);
    assert.equal(sim.writes().length,0);
  }
  assert.doesNotMatch(logged.join(" "),/Private|pottery/);
});

test("safe transport handles tools, old providers, fences and incomplete JSON",()=>{
  const choice=content=>({finish_reason:"stop",message:{content}});
  const plain=choice("Hello");
  assert.equal(unpackMemoryChoice(plain),plain);
  const tool={finish_reason:"tool_calls",message:{tool_calls:[{}]}};
  assert.equal(unpackMemoryChoice(tool),tool);
  for(const body of ['{"reply":"Hello","mem', '{"reply":"Hello","memory_note":', '```json\n{"reply":"Hello","memory_note":null}\n```'])
    assert.equal(unpackMemoryChoice(choice(body)).message.content,"Hello");
  assert.throws(()=>unpackMemoryChoice(choice('{"memory_note":"bad"}')));
  assert.throws(()=>unpackMemoryChoice(choice('{"reply":"[wa:fact secret]"}')));
});

test("a detached memory object never leaves its opening brace in WhatsApp text",()=>{
  const choice=content=>({finish_reason:"stop",message:{content}});
  for (const tail of [' {"memory_note":null}', '\n\n{"memory_note":{"kind":"fact"',
    '\n```json\n{ "memory_note":null }\n```', ' {', ' {"saved_context":[]}', ' memory_note: null']) {
    const cleaned=unpackMemoryChoice(choice("Pehli baat.\n\nSab theek hai?"+tail));
    assert.equal(cleaned.message.content,"Pehli baat.\n\nSab theek hai?");
    assert.equal(cleaned.memoryNote,undefined);
  }
  for(const text of ["A set {a, b}", "A bracket { in a sentence.", "JSON example: {\"n\":1}"]){
    assert.equal(unpackMemoryChoice(choice(text)).message.content,text);
  }
  assert.throws(()=>unpackMemoryChoice(choice('{"memory_note":null}')));
});
