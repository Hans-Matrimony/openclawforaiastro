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

function simulation({ reject, offline, many, failSearch, notes = [] } = {}) {
  const answers = [], data = new Map(), calls = [], contexts = [];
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
    contexts.push(JSON.parse(requestBody.messages[1].content));
    const reply = "Take things one step at a time.";
    const content = requestBody.messages[0].content.includes("memory_note")
      ? JSON.stringify({reply, memory_note:notes.shift() ?? null}) : reply;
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
  return {turn,answers,calls,contexts,data,writes:()=>calls.filter(x=>x.route==="/memory/add"),
    advance:days=>{time+=days*86400000;}};
}

const fact = excerpt => ({kind:"fact", excerpt});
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
test("safe transport handles tools, old providers, fences and incomplete JSON",()=>{
  const choice=content=>({finish_reason:"stop",message:{content}});
  const plain=choice("Hello");
  assert.equal(unpackMemoryChoice(plain),plain);
  const tool={finish_reason:"tool_calls",message:{tool_calls:[{}]}};
  assert.equal(unpackMemoryChoice(tool),tool);
  for(const body of ['{"reply":"Hello","memory_note":', '```json\n{"reply":"Hello","memory_note":null}\n```'])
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
