import test from "node:test";
import assert from "node:assert/strict";
import { directAnswer } from "../extensions/reviewed-reading/direct/agent.mjs";
import { flashPilot, withFlashPilot } from "../extensions/reviewed-reading/direct/flash-pilot.mjs";

const pilot = "+919000000018";
const second = "+919000000020";
const normal = "+919000000019";
const luna = "openai/gpt-6-luna";
const flash = "deepseek/deepseek-v4-flash";
const env = Object.freeze({
  OPENROUTER_API_KEY: "test",
  ASTROFRIEND_DIRECT_MODE: "production",
  ASTROFRIEND_DIRECT_ENVIRONMENT: "production",
  VEDASTRO_DIRECT_FLOW: "source",
  ASTROFRIEND_OPEN_CALCULATION_FLOW: "1",
  ASTROFRIEND_CONVERSATION_MEMORY_ENABLED: "1",
  ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED: "0",
  ASTROFRIEND_CONVERSATION_MODEL: luna,
  ASTROFRIEND_READING_WRITER_MODEL: luna,
  ASTROFRIEND_FLASH_TEXT_ACCOUNT: pilot,
  ASTROFRIEND_FLASH_TEXT_ACCOUNT_2: second,
});
const value = {
  user_id: pilot, query: "Aaj din achha tha", history: [], language: "hinglish",
  birth: {date: "1998-10-18", time: "06:35", location_name: "Jaipur, Rajasthan, India"},
  reply_surface: "whatsapp",
};
const say = content => ({finish_reason:"stop",message:{content}});
const options = fetchImpl => ({env, fetchImpl, makeMemory:()=>({read:async()=>[],write:assert.fail})});
const response = (choice,model) => Response.json({model,choices:[choice]});

test("exact pilot accounts only, excluding audio and spoofed identifiers",()=>{
  for (const user_id of [second,second.slice(1),second.slice(3)]) {
    assert.ok(flashPilot({...value,user_id},env));
    assert.equal(flashPilot({...value,user_id,input_mode:"audio"},env),false);
    assert.equal(flashPilot({...value,user_id},{...env,ASTROFRIEND_FLASH_TEXT_ACCOUNT_2:undefined}),false);
  }
  assert.equal(flashPilot({...value,user_id:normal,query:second},env),false);
  for (const user_id of [pilot,pilot.slice(1),pilot.slice(3)]) assert.ok(flashPilot({...value,user_id},env));
  for (const user_id of [normal,"0018","app:"+pilot,"1"+pilot.slice(1),null]) {
    assert.equal(flashPilot({...value,user_id,query:pilot},env),false);
  }
  for (const id of [undefined,"","*",pilot+","+normal,normal]) {
    assert.equal(flashPilot(value,{...env,ASTROFRIEND_FLASH_TEXT_ACCOUNT:id}),false);
  }
  assert.equal(flashPilot({...value,input_mode:"audio"},env),false);
  assert.equal(flashPilot({...value,reply_surface:"voice"},env),false);
});

test("simultaneous requests never share writer settings, including across surfaces",async()=>{
  await Promise.all(Array.from({length:24},async(_,i)=>{
    const user_id=[pilot,second,normal][Math.floor(i/3)%3];
    const seen=[];
    const result=await directAnswer({...value,user_id,reply_surface:["web","app","whatsapp"][i%3]},
      options(async(url,opts)=>{
        const b=JSON.parse(opts.body);
        seen.push(b.model);
        await new Promise(resolve=>setTimeout(resolve,i%5));
        return response(say("Kya achha hua aaj? "+i),b.model);
      }));
    assert.deepEqual(seen,[user_id===normal?luna:flash]);
    assert.equal(result.reply,"Kya achha hua aaj? "+i);
  }));
});

for(const [label,user_id] of Object.entries({pilot,second,normal}))test("checked event timing using "+label+" writer",async()=>{
  const seen=[];
  const result=await directAnswer({...value,user_id,query:"meri shaadi kb hogi"},options(async(url,opts)=>{
    const body=JSON.parse(opts.body);
    seen.push(body.model);
    if(seen.length===1)return response({finish_reason:"tool_calls",message:{tool_calls:[{
      type:"function",id:"event",function:{name:"calculate_event_timing",arguments:JSON.stringify({subject:"self",topic:"marriage",event:"marriage"})},
    }]}},body.model);
    const data=JSON.parse(body.messages.at(-1).content);
    assert.ok(data.event_timing.selected);
    return response(say("Shaadi ke liye samay achha dikh raha hai."),body.model);
  }));
  const expected=user_id===normal?luna:flash;
  assert.deepEqual(seen,[expected,expected]);
  assert.deepEqual(result.answer_reading_tools,["calculate_event_timing"]);
});

for(const [name,choice] of Object.entries({
  empty:say(""),unsupported:say("Aapki shaadi 2029 mein hogi."),ungrounded:say("Shani ki dasha hai."),
  relative:say("Agle 2-3 saal mein shaadi ke yog ban sakte hain."),
  invented:say("Aapke chart mein Shukra ki sthiti shubh hai."),
  repeated:say("Birth details bata dijiye."),script:say("आपकी शादी का समय अच्छा है।"),
  malformed:{finish_reason:"tool_calls",message:{tool_calls:[{id:"bad",function:{name:"calculate_event_timing",arguments:"{"}}]}},
  truncated:{finish_reason:"length",message:{content:"oops"}},
  unavailable:null,
}))test("discard "+name+" pilot draft and reuse original request on Luna",async()=>{
  const seen=[];
  const result=await directAnswer(value,options(async(url,opts)=>{
    const body=JSON.parse(opts.body);
    seen.push(body.model);
    if(body.model===flash)return choice?response(choice,flash):new Response("",{status:502});
    assert.ok(!body.messages[0].content.includes("For ordinary conversation give"));
    return response(say("Bataiye, aaj kya achha hua?"),luna);
  }));
  assert.deepEqual(seen,[flash,luna]);
  assert.equal(result.reply,"Bataiye, aaj kya achha hua?");
});
test("review and cancelled turns do not initiate a pilot retry",async()=>{
  const controller=new AbortController();
  const seen=[];
  const generate=withFlashPilot(value,env,controller.signal,false,async(body,model)=>{
    seen.push(model);
    if(!body.review)controller.abort();
    return say("");
  });
  await generate({review:true});
  await assert.rejects(generate({messages:[{role:"system",content:"test"}]}),{name:"AbortError"});
  assert.deepEqual(seen,[undefined,flash]);
});
test("a window outside the calculator evidence is discarded, without repeating the calculation",async()=>{
  const seen=[];
  const generate=withFlashPilot(value,env,null,false,async(body,model)=>{
    seen.push(model);
    return say(model?"March 2031 se April 2031":"December 2026 se January 2027");
  });
  const messages=[{role:"system",content:"test"},{role:"tool",content:JSON.stringify({
    event_timing:{selected:{from:"2026-12",to:"2027-01"}}
  })}];
  assert.equal((await generate({messages})).message.content,"December 2026 se January 2027");
  assert.deepEqual(seen,[flash,undefined]);
});
