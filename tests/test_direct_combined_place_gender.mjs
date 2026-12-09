import assert from "node:assert/strict";
import test from "node:test";
import { selfPlaceSource } from "../extensions/reviewed-reading/direct/self-place-source.mjs";
import { indiaPlace } from "../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs";

const form = {role:"assistant",text:"Could you please share your details:\n\nPlace of Birth:\nGender:"};
const answer = (text, question=form) => ({query:"My future", history:[question,{role:"user",text}]});
test("combined self form uses exact known city, not the gender token as qualifier", () => {
  for (const text of ["Damoh man","Damoh male","Damoh, female","Damoh woman"]) {
    assert.deepEqual(selfPlaceSource(answer(text), "Damoh", indiaPlace), {message_index:1,text:"Damoh"});
  }
});
test("genuine unresolved qualifiers remain unresolved; never substitute another city", () => {
  for (const text of ["Damoh Bihar","Damoh village man","Damoh unknown"]) {
    assert.deepEqual(selfPlaceSource(answer(text), "Damoh", indiaPlace), {message_index:1,text});
  }
  assert.deepEqual(selfPlaceSource(answer("Damoh man",{role:"assistant",text:"Your birth place?"}),"Damoh",indiaPlace),{message_index:1,text:"Damoh man"});
});

test("a resolved city in the combined form reaches an actual chart tool", async () => {
  const {openCalculationAnswer}=await import("../extensions/reviewed-reading/direct/open-calculation-adapter.mjs");
  const value={user_id:"synthetic_place_gender",user_gender:"male",language:"en",reply_surface:"whatsapp",
    query:"Tell me about my career.",birth:{date:"15 June 1988",time:"5:30 AM",location_name:"Damoh"},
    history:answer("Damoh man").history};
  const before=structuredClone(value);let calls=0;
  const result=await openCalculationAnswer(value,{env:{OPENROUTER_API_KEY:"test",ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED:"0"},
    fetchImpl:async (_url, options)=>{
      const body=JSON.parse(options.body);
      if(++calls===1)return Response.json({choices:[{finish_reason:"tool_calls",message:{tool_calls:[{id:"source",type:"function",function:{name:"mcp__VedAstro__get_horoscope_predictions",arguments:JSON.stringify({subject:"self"})}}]}}]});
      const tool=JSON.parse(body.messages.findLast(row=>row.role==="tool").content);
      assert.ok(tool.chart_factors,JSON.stringify(tool));assert.ok(!tool.reason_code);
      return Response.json({choices:[{finish_reason:"stop",message:{content:"Your career reading is ready."}}]});
    }});
  assert.deepEqual(result.answer_reading_tools,["get_horoscope_predictions"]);assert.equal(calls,2);assert.deepEqual(value,before);
});
