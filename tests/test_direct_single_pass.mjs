import test from 'node:test';
import assert from 'node:assert/strict';
import {openCalculationFlow} from '../extensions/reviewed-reading/direct/open-calculation-flow.mjs';
import {openCalculationAnswer} from '../extensions/reviewed-reading/direct/open-calculation-adapter.mjs';
const reply=content=>({finish_reason:'stop',message:{content}});
const tool=(event='marriage')=>({finish_reason:'tool_calls',message:{tool_calls:[{id:'c1',type:'function',function:{name:'calculate_event_timing',arguments:JSON.stringify({topic:'marriage',event,subject:'self'})}}]}});
const value={user_id:'919000009997',query:'Meri shaadi kab hogi?',language:'hinglish',history:[],user_gender:'male'};

for (const [gender,name,grammar] of [['male','Meera','feminine first-person'],['female','Aarav','masculine first-person']]) {
  test(`single-pass conversation keeps ${name} persona for ${gender} users without a judge`,async()=>{
    let calls=0;
    const result=await openCalculationFlow({...value,user_gender:gender,query:'Aaj akela mehsoos ho raha hai.'},{reviewEnabled:false,
      execute:()=>assert.fail('No calculation for emotional conversation'),
      generate:async body=>{
        calls++;assert.equal(body.review,undefined);assert.equal(body.response_format,undefined);
        assert.match(body.messages[0].content,new RegExp(`you are ${name}`));
        assert.ok(body.messages[0].content.includes(grammar));
        return reply('Main yahin hoon. Aaj kya hua?');
      }});
    assert.equal(calls,1);assert.equal(result.reviewed,false);assert.equal(result.outcome,'answered');
  });
}

test('a successful calculation gets one answer with no reviewer or review-repair calls',async()=>{
  let calls=0,tools=0;
  const result=await openCalculationFlow(value,{reviewEnabled:false,
    execute:async()=>{tools++;return {event_timing:{status:'calculated'}};},
    generate:async body=>{assert.equal(body.review,undefined);return ++calls===1?tool():reply('Aapke liye calculated period behtar dikh raha hai.');}});
  assert.equal(calls,2);assert.equal(tools,1);assert.equal(result.outcome,'answered');
  assert.deepEqual(result.tools,['calculate_event_timing']);
});

for(const [status,outcome] of [['needs_birth_details','needs_details'],['confirmation_required','needs_details'],['unavailable','calculation_unavailable']]) {
  test(`single-pass retains ${status} as ${outcome}, never successful chart evidence`,async()=>{
    let calls=0;
    const result=await openCalculationFlow(value,{reviewEnabled:false,execute:async()=>({status}),
      generate:async body=>{assert.equal(body.review,undefined);return ++calls===1?tool():reply('Aapka janam ka samay kya hai?');}});
    assert.equal(result.outcome,outcome);assert.deepEqual(result.tools,[]);assert.equal(calls,2);
  });
}

test('wrong tool arguments still get corrected from source without a model judge',async()=>{
  let calls=0,executions=0;
  const result=await openCalculationFlow(value,{reviewEnabled:false,
    execute:async()=>++executions===1?{status:'retry_arguments'}:{event_timing:{status:'calculated'}},
    generate:async body=>{assert.equal(body.review,undefined);calls++;return calls===1?tool('invalid'):calls===3?tool():reply('A source-grounded answer.');}});
  assert.equal(executions,2);assert.equal(calls,4);assert.equal(result.outcome,'answered');
});

test('disabled-review adapter advertises source checks without falsely claiming model review',async()=>{
  let calls=0;
  const result=await openCalculationAnswer({...value,query:'Aaj kaisa lag raha hai?'},{
    env:{OPENROUTER_API_KEY:'test',ASTROFRIEND_READING_WRITER_MODEL:'openai/gpt-6-luna',ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED:'0'},
    fetchImpl:async(_url,options)=>{
      calls++;const body=JSON.parse(options.body);assert.equal(body.response_format,undefined);
      return new Response(JSON.stringify({choices:[reply('Main theek hoon, aap kaise hain?')],usage:{cost:0}}));
    }});
  assert.equal(calls,1);assert.deepEqual(result.answer_validation,['open_calculation_source_checked']);
});
