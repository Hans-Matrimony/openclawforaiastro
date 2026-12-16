import assert from "node:assert/strict";
import {openCalculationAnswer} from "../extensions/reviewed-reading/direct/open-calculation-adapter.mjs";
const details = "Mera naam Neel hai. Janam 9 August 2000, 4:25 PM, Kanpur Uttar Pradesh.";
const self = details + " Meri kundli se batao main nayi car kab tak khareed paunga?";
const indirect = details + " Kundli se batao main nayi car kab tak khareed paunga?";
const hindi = details + " मेरी कुंडली से बताओ, मैं नई कार कब खरीद पाऊँगा?";
const initial = {
  date:{text:"9 August 2000",message_index:-1},
  time:{text:"4:25 PM",message_index:-1},
  place:{text:"Kanpur Uttar Pradesh",message_index:-1},
};
const from = (fields,index)=>Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,{...value,message_index:index}]));
const fixtures = [
  {id:"explicit self",query:self, expect:[true,true]},
  {id:"indirect self",query:indirect, expect:[true,true]},
  {id:"Devanagari self",query:hindi, expect:[true,true]},
  {id:"unrelated older relative mention",query:self,history:[{role:"user",text:"My sister is learning the piano."}], expect:[true,true]},
  {id:"history only without self phrase",query:"Car ka strong time batao.",history:[{role:"user",text:indirect}],fields:from(initial,0), expect:[true,true]},
  {id:"history with later explicit self phrase",query:"Meri kundli se car ka strong time batao.",history:[{role:"user",text:indirect}],fields:from(initial,0), expect:[true,true]},
  {id:"split first own fields",query:"My birthplace is Kanpur Uttar Pradesh.",history:[{role:"user",text:"My birth date is 9 August 2000 and my birth time is 4:25 PM."}],fields:{...from(initial,0),place:initial.place}, expect:[true,true]},
  {id:"partial first intake",query:"My birth date is 9 August 2000 and my birth time is 4:25 PM.",fields:{date:initial.date,time:initial.time}, expect:[false,false],exports:["date", "time"],missing:["place"]},
  {id:"finish a saved partial profile",query:"Kanpur Uttar Pradesh",birth:{date:"2000-08-09",time:"16:25"},fields:{place:initial.place},expect:[true,false],exports:["location_name"]},
  {id:"saved profile",query:"Meri kundli se car ka time?",birth:{date:"2000-08-09",time:"16:25",location_name:"Kanpur Uttar Pradesh"},fields:{},expect:[true,false]},
  {id:"relative profile",query:"Mere bhai ka birth date 9 August 2000, time 4:25 PM, Kanpur Uttar Pradesh. Uski nayi car kab ayegi?",subject:"other",expect:[true,false]},
  {id:"relative misclassified as self",query:details,history:[{role:"assistant",text:"Please share your sister's birth date, birth time and place."}],expect:[true,false]},
  {id:"assistant-only fields",query:"Meri kundli se car ka time?",history:[{role:"assistant",text:details}],fields:from(initial,0),expect:[false,false]},
  {id:"WhatsApp surface",query:self,surface:"whatsapp",expect:[true,false]},
];
const output = await Promise.all(fixtures.map(async (fixture,index)=>{
  let result;
  const fields = fixture.fields ?? initial;
  const opts = {
    env: {OPENROUTER_API_KEY:"test", ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED:"0"},
    now: () => new Date("2026-12-16T12:00:00Z"),
    fetchImpl: async (_url,{body})=>{
      const {messages}=JSON.parse(body);
      const tool=messages.findLast(row=>row.role==="tool");
      if(!tool)return Response.json({choices:[{finish_reason:"tool_calls",message:{tool_calls:[{
        id:"tool-"+index,type:"function",function:{name:"calculate_event_timing",
          arguments:JSON.stringify({topic:"vehicle",event:"purchase",subject:fixture.subject??"self",
            ...(Object.keys(fields).length?{birth_fields:fields}:{})})}
      }]}}]});
      result=JSON.parse(tool.content);
      return Response.json({choices:[{finish_reason:"stop",message:{content:result.event_timing?
        "Kundli ke hisaab se car kharidne ka ek sambhavit samay dikh raha hai.":
        "Janam-sthan bata dijiye."}}]});
    },
  };
  const response=await openCalculationAnswer({user_id:"synthetic-audit-"+index,query:fixture.query,
    history:fixture.history??[],reply_surface:fixture.surface??(index%2?"app":"web"),birth:fixture.birth,
    user_gender:"male",language:"hinglish"},opts);
  const actual=[Boolean(result?.event_timing?.selected??(Array.isArray(result?.event_timing?.windows)&&result.event_timing.windows.length)),
    Boolean(response.answer_fresh_self_birth)];
  const exports = Object.keys(response.answer_self_birth_fields ?? {}).sort();
  return {case:fixture.id,calc:actual[0],saves:actual[1],
    missing:result?.fields??null,toolStatus:result?.status??null,reason:result?.reason_code??null,
    expected:fixture.expect,exports,
    pass:actual.every((value,i)=>value===fixture.expect[i]) &&
      JSON.stringify(exports) === JSON.stringify(fixture.exports ?? (fixture.expect[1] ? ["date", "location_name", "time"] : [])) &&
      (!fixture.missing || JSON.stringify(result?.fields) === JSON.stringify(fixture.missing))};
}));
for (const result of output) assert.ok(result.pass, JSON.stringify(result));
assert.ok(output.every(row=>row.pass));

