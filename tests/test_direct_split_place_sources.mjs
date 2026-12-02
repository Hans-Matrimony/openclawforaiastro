import test from 'node:test';
import assert from 'node:assert/strict';
import {openCalculationAnswer} from '../extensions/reviewed-reading/direct/open-calculation-adapter.mjs';
import {geocode} from '../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs';
const env={OPENROUTER_API_KEY:'test',ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED:'0'};
const value={user_id:'synthetic-split-place',language:'hinglish',reply_surface:'whatsapp',
  birth:{date:'18 September 1994',time:'11:00 PM'},
  query:'Ab meri kundli se batao',history:[
    {role:'user',text:'Maharashtra vittalwadi'},
    {role:'assistant',text:'Kaunsa district?'}, {role:'user',text:'Satara'},
    {role:'assistant',text:'Kya yeh Wai taluka wala hai?'}, {role:'user',text:'Wai'},
  ]};
const fields={message_index:0,text:'vittalwadi',qualifier_sources:[
  {message_index:0,text:'Maharashtra'}, {message_index:2,text:'Satara'}, {message_index:4,text:'Wai'},
]};
const tool=place=>({finish_reason:'tool_calls',message:{tool_calls:[{id:'village',type:'function',function:{
  name:'mcp__VedAstro__get_horoscope_predictions',arguments:JSON.stringify({subject:'self',birth_fields:{place}}),
}}]}});
for(const invalid of [null,'assistant','changed_text'])test(`split birthplace reaches the actual village after source correction: ${invalid}`,async()=>{
  let calls=0;
  const answer=await openCalculationAnswer(value,{env,fetchImpl:async(url,options)=>{
    const body=JSON.parse(options.body);calls++;
    if(calls===1){
      const place=structuredClone(fields);
      if(invalid==='assistant')place.qualifier_sources[2].message_index=3;
      if(invalid==='changed_text')place.qualifier_sources[2].text='Karad';
      return Response.json({choices:[tool(place)]});
    }
    const result=JSON.parse(body.messages.at(-1).content);
    if(invalid&&calls===2){assert.equal(result.status,'retry_arguments');return Response.json({choices:[tool(fields)]});}
    assert.ok(result.chart_factors,JSON.stringify(result));
    assert.deepEqual(geocode('vittalwadi Maharashtra Satara Wai'),{name:'Vitthalwadi',latitude:17.944142,longitude:73.816059,tzOffset:'+05:30'});
    return Response.json({choices:[{finish_reason:'stop',message:{content:'Yeh aapke gaon ki kundli se jawab hai.'}}]});
  }});
  assert.deepEqual(answer.answer_reading_tools,['get_horoscope_predictions']);
  assert.equal(calls,invalid?3:2);
});
test('ambiguous village is never silently replaced by Wai or Satara city',()=>{
  for(const place of ['Vittalwadi','Vithalwadi Maharashtra','Vittalwadi Satara','Vittalwadi Karad Satara Maharashtra','Vittalwadi Wai Bihar'])assert.equal(geocode(place),null,place);
  assert.ok(geocode('Vithalwadi Wai Satara Maharashtra'));
  assert.ok(geocode('विठ्ठलवाडी वाई सातारा महाराष्ट्र'));
  assert.notDeepEqual(geocode('Wai Maharashtra'),geocode('Vithalwadi Wai Satara Maharashtra'));
});
