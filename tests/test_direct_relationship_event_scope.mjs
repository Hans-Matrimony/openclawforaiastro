import test from 'node:test';
import assert from 'node:assert/strict';
import {openCalculationAnswer} from '../extensions/reviewed-reading/direct/open-calculation-adapter.mjs';

void test('a requested reunion never relabels the calculated general relationship window', async()=>{
  let calls=0;
  const result=await openCalculationAnswer({user_id:'fictional-relationship-scope',query:'Per ladki se baat kab hogi?',
    language:'hinglish',reply_surface:'whatsapp',user_gender:'male',
    birth:{date:'18 October 1998',time:'08:00 AM',location_name:'Jaipur Rajasthan India'},
    history:[{role:'user',text:'Jagde ke baad baat band hai.'}]},
    {env:{OPENROUTER_API_KEY:'test',ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED:'0'},
      fetchImpl:async(_url,options)=>{
        const body=JSON.parse(options.body);assert.equal(body.response_format,undefined);
        if(++calls===1){
          return Response.json({choices:[{finish_reason:'tool_calls',message:{tool_calls:[{
            id:'relationship',type:'function',function:{name:'calculate_event_timing',arguments:JSON.stringify({subject:'self',topic:'relationship',event:'specific partner starts talking again'})},
          }]}}]});
        }
        const evidence=JSON.parse(body.messages.findLast(m=>m.role==='tool').content);
        assert.equal(evidence.requested_event,'general_relationship_opportunities');
        assert.equal(evidence.calculation_scope,'relationship');
        assert.ok(evidence.event_timing.selected);
        assert.match(evidence.interpretation,/Label that scope in the opening sentence/);
        assert.match(evidence.interpretation,/without making the user wait/);
        return Response.json({choices:[{finish_reason:'stop',message:{content:'Yeh rishton ke liye behtar maukon ka samay hai.'}}]});
      }});
  assert.equal(calls,2);assert.deepEqual(result.answer_reading_tools,['calculate_event_timing']);
});
