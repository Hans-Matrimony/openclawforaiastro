import assert from "node:assert/strict";
import test from "node:test";
import { geocode } from "../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs";
import { selfPlaceSource } from "../extensions/reviewed-reading/direct/self-place-source.mjs";
import { openCalculationAnswer } from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
import { createTools } from "../extensions/reviewed-reading/direct/tools.mjs";
import { sourceReading } from "../extensions/reviewed-reading/direct/source-engine.mjs";

const address = "Rohini   tq. Chalisgav";
const history = [
  {role:"assistant",text:"Aapki date aur time mil gaye. Aapka janm-sthan aur tehsil kya hai?"},
  {role:"user",text:address},
  {role:"assistant",text:"Rohini ka local spelling bhejiye."},
  {role:"user",text:"Rohini"},
];
const value = {user_id:"synthetic_qualified_homonym",user_gender:"male",language:"hinglish",reply_surface:"whatsapp",
  query:"21/2/1995\n2/45 Am\nRohini", history,
  birth:{date:"21 February 1995",time:"02:45 AM",location_name:"Rohini"}};

void test("closed administrative spellings resolve the existing qualified village without replacing its point", () => {
  const expected=geocode("Rohini Chalisgaon");
  assert.equal(expected.latitude,20.37022);
  for(const text of [address,"Rohini tq Chalisgaav","Rohini Chalisgav Jalgav Maharastr"]){
    assert.deepEqual(geocode(text),expected,text);
  }
  assert.notEqual(geocode("Rohini").latitude,expected.latitude,"reproduce the bare Delhi namesake");
  for(const text of ["Rohini tq Chalisgav Bihar","Rohini Chalisgav Dhule","Rohini tq Unknown"]){
    assert.equal(geocode(text),null,text);
  }
});

void test("a short repeated birthplace retains earlier same-person region evidence", () => {
  assert.deepEqual(selfPlaceSource(value,"Rohini",geocode),{message_index:1,text:address});
  assert.equal(selfPlaceSource({...value,history:history.map(t=>t.role==='user'?{...t,role:'assistant'}:t)},"Rohini",geocode),null);
  assert.equal(selfPlaceSource({...value,history:[{role:"user",text:"My son's birthplace "+address}]},"Rohini",geocode),null);
  assert.equal(selfPlaceSource(value,"Rohini Chalisgaon",geocode),null,"do not replace an already-qualified saved profile");
  const conflicting=[...history,{role:"user",text:"My birthplace is Rohini tq Chalisgav Bihar"}];
  assert.equal(selfPlaceSource({...value,history:conflicting},"Rohini",geocode).text,"Rohini tq Chalisgav Bihar",
    "the conflicting full source must fail its lookup instead of silently selecting Delhi");
});

for(const explicitBareArgument of [false,true]){
  void test(`real chart execution uses earlier full qualifiers when the writer supplies a bare name: ${explicitBareArgument}`,async()=>{
    let calls=0;
    const calculations=[];
    const original=structuredClone(value);
    const result=await openCalculationAnswer(value,{
      env:{OPENROUTER_API_KEY:"fixture",ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED:"0",VEDASTRO_DIRECT_FLOW:"source"},
      makeTools:options=>createTools({...options,reading:async(name,args,birth,settings)=>{
        calculations.push(structuredClone(args));
        assert.equal(args.location_name,address);
        return sourceReading(name,args,birth,settings);
      }}),
      fetchImpl:async(_url,options)=>{
        const body=JSON.parse(options.body);
        if(++calls===1){
          const args={subject:"self",...(explicitBareArgument?{birth_fields:{place:{message_index:4,text:"Rohini"}}}:{})};
          return Response.json({choices:[{finish_reason:"tool_calls",message:{tool_calls:[{id:"qualified",type:"function",
            function:{name:"mcp__VedAstro__get_horoscope_predictions",arguments:JSON.stringify(args)}}]}}]});
        }
        const tool=JSON.parse(body.messages.findLast(m=>m.role==='tool').content);
        assert.ok(tool.chart_factors,JSON.stringify(tool));
        assert.equal(tool.reason_code,undefined);
        return Response.json({choices:[{finish_reason:"stop",message:{content:"Aapke diye hue janm-sthan se reading mil gayi."}}]});
      },
    });
    assert.equal(calls,2);assert.equal(calculations.length,1);
    assert.deepEqual(result.answer_reading_tools,["get_horoscope_predictions"]);
    assert.deepEqual(value,original,"no saved profile or original source mutation");
  });
}
