import test from 'node:test';
import assert from 'node:assert/strict';
import {openCalculationAnswer} from '../extensions/reviewed-reading/direct/open-calculation-adapter.mjs';
import {sourceDate, sourceTime} from '../extensions/reviewed-reading/direct/source-engine.mjs';
import {matchingFormText} from '../extensions/reviewed-reading/direct/matching-text.mjs';

const env={OPENROUTER_API_KEY:'test',ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED:'0'};

void test('explicit chat separators and spaced AM time reach a real chart directly',async()=>{
  for(const date of ['18:10:1998','18_10_1998']) {
    assert.equal(sourceDate(date),'18/10/1998');
    assert.equal(sourceTime('12 15 am'),'00:15');
    let calls=0;
    const answer=await openCalculationAnswer({user_id:'synthetic-format-user',query:'Please explain my chart',
      language:'english',birth:{date,time:'12 15 am',location_name:'Jaipur Rajasthan India'}},
      {env,fetchImpl:async(_url,options)=>{
        const body=JSON.parse(options.body);
        if(++calls===1) { return Response.json({choices:[{finish_reason:'tool_calls',message:{tool_calls:[{
          id:'format',type:'function',function:{name:'mcp__VedAstro__get_horoscope_predictions',arguments:JSON.stringify({subject:'self'})},
        }]}}]}); }
        assert.ok(JSON.parse(body.messages.at(-1).content).chart_factors);
        return Response.json({choices:[{finish_reason:'stop',message:{content:'Here is your chart reading.'}}]});
      }});
    assert.equal(calls,2);
    assert.deepEqual(answer.answer_reading_tools,['get_horoscope_predictions']);
  }
});

void test('relative field evidence preserves the same explicit date and clock formats through the final handoff',async()=>{
  for(const date of ['18:10:1998','18_10_1998']) {
    let calls=0;
    const answer=await openCalculationAnswer({user_id:'synthetic-relative-format',query:'12 15 am',language:'hinglish',
      history:[{role:'user',text:'My husband'},{role:'user',text:date},{role:'user',text:'Mohammadabad Ghazipur Uttar Pradesh'}]},
      {env,fetchImpl:async(_url,options)=>{
        const body=JSON.parse(options.body);
        if(++calls===1) { return Response.json({choices:[{finish_reason:'tool_calls',message:{tool_calls:[{
          id:'relative-format',type:'function',function:{name:'mcp__VedAstro__get_horoscope_predictions',arguments:JSON.stringify({subject:'other',birth_fields:{
            date:{message_index:1,text:date},time:{message_index:-1,text:'12 15 am'},place:{message_index:2,text:'Mohammadabad Ghazipur Uttar Pradesh'},
          }})},
        }]}}]}); }
        assert.ok(JSON.parse(body.messages.at(-1).content).chart_factors);
        return Response.json({choices:[{finish_reason:'stop',message:{content:'Unke kaam ke baare mein yeh sanket hain.'}}]});
      }});
    assert.equal(calls,2);assert.deepEqual(answer.answer_reading_tools,['get_horoscope_predictions']);
  }
});
const value={user_id:'synthetic-split-date',language:'hinglish',reply_surface:'whatsapp',
  query:'Ab meri shaadi ka samay batao',history:[
    {role:'user',text:'Meri birth details: 18.9.94 rat 11baje Jaipur Rajasthan'},
    {role:'assistant',text:'Janm ka four-digit year?'},
    {role:'user',text:'1994'},
    {role:'assistant',text:'Janm ka mahina?'},
    {role:'user',text:'18 sitamber'},
  ]};

test('explicit day/month and corrected year reach a real chart without repeating the form',async()=>{
  let calls=0;
  const answer=await openCalculationAnswer(value,{env,fetchImpl:async(url,options)=>{
    const body=JSON.parse(options.body);
    assert.equal(body.response_format,undefined);
    if(++calls===1)return Response.json({choices:[{finish_reason:'tool_calls',message:{tool_calls:[{
      id:'split',type:'function',function:{name:'mcp__VedAstro__get_horoscope_predictions',arguments:JSON.stringify({subject:'other',birth_fields:{
        date:{message_index:4,text:'18 sitamber',year_source:{message_index:2,text:'1994'}},
        time:{message_index:0,text:'rat 11baje'},place:{message_index:0,text:'Jaipur Rajasthan'},
      }})},
    }]}}]});
    const result=JSON.parse(body.messages.at(-1).content);
    assert.ok(result.chart_factors,JSON.stringify(result));
    return Response.json({choices:[{finish_reason:'stop',message:{content:'Chart ke hisaab se yeh samay behtar hai.'}}]});
  }});
  assert.equal(calls,2);
  assert.deepEqual(answer.answer_reading_tools,['get_horoscope_predictions']);
});

for(const [label,index,text,history] of [
  ['assistant year',1,'1994',[{role:'assistant',text:'1994'}]],
  ['phone substring',0,'1994',[{role:'user',text:'919941234567'}]],
  ['guessed year',0,'1994',[{role:'user',text:'assume 1994'}]],
])test(`split date rejects ${label}`,async()=>{
  let calls=0;
  const rows=[...history,{role:'user',text:'18 sitamber rat 11baje Jaipur Rajasthan'},{role:'user',text:'1994'}];
  await openCalculationAnswer({...value,history:rows},{env,fetchImpl:async(url,options)=>{
    const body=JSON.parse(options.body);
    calls++;
    if(calls===2)assert.equal(JSON.parse(body.messages.at(-1).content).status,'retry_arguments');
    if(calls<=2)return Response.json({choices:[{finish_reason:'tool_calls',message:{tool_calls:[{
      id:'source'+calls,type:'function',function:{name:'mcp__VedAstro__get_horoscope_predictions',arguments:JSON.stringify({subject:'other',birth_fields:{
        date:{message_index:rows.length-2,text:'18 sitamber',year_source:calls===1?{message_index:label==='assistant year'?0:index,text}:{message_index:rows.length-1,text:'1994'}},
        time:{message_index:rows.length-2,text:'rat 11baje'},place:{message_index:rows.length-2,text:'Jaipur Rajasthan'},
      }})},
    }]}}]});
    assert.ok(JSON.parse(body.messages.at(-1).content).chart_factors);
    return Response.json({choices:[{finish_reason:'stop',message:{content:'Here is the source-backed reading.'}}]});
  }});
});

test('Roman month and compact night clock retain their exact calendar meaning',()=>{
  assert.equal(sourceDate('18 sitamber 1994'),'18/9/1994');
  assert.equal(sourceTime(matchingFormText('rat 11baje')),'23:00');
  assert.equal(matchingFormText('rat 12baje'),'');
});

for(const relative of [false,true])test('confirmed numeric short-year date preserves exact day/month and corrected clock; relative context='+relative,async()=>{
  const history=[
    {role:'user',text:relative?'Mere partner ki shaadi kab hogi?':'Meri shaadi kab hogi?'},
    {role:'assistant',text:'Janm tareekh, samay aur sthan?'},
    {role:'user',text:'31-10 -93'},
    {role:'user',text:'2.45 p.m'},
    {role:'user',text:'Alwar Rajasthan'},
    {role:'user',text:'Time 2:50 PM hai'},
  ];
  let calls=0;
  const answer=await openCalculationAnswer({...value,reply_surface:'web',query:'1993',history},{env,fetchImpl:async(_url,options)=>{
    const body=JSON.parse(options.body);
    if(++calls===1)return Response.json({choices:[{finish_reason:'tool_calls',message:{tool_calls:[{
      id:'numeric-split',type:'function',function:{name:'mcp__VedAstro__get_horoscope_predictions',arguments:JSON.stringify({subject:'self',birth_fields:{
        date:{message_index:2,text:'31-10 -93',year_source:{message_index:-1,text:'1993'}},
        time:{message_index:5,text:'2:50 PM'},place:{message_index:4,text:'Alwar Rajasthan'}
      }})}
    }]}}]});
    assert.ok(JSON.parse(body.messages.at(-1).content).chart_factors);
    return Response.json({choices:[{finish_reason:'stop',message:{content:'Kundli ke hisaab se yeh samay behtar hai.'}}]});
  }});
  assert.equal(calls,2);
  assert.deepEqual(answer.answer_reading_tools,['get_horoscope_predictions']);
  assert.deepEqual(answer.answer_fresh_self_birth,relative?undefined:{date:'31/10/1993',time:'14:50',location_name:'Alwar Rajasthan'});
});

test('confirmed numeric dates reject conflicts and invalid calendar days',async()=>{
  const {sourceDateWithYear}=await import('../extensions/reviewed-reading/direct/source-engine.mjs');
  for(const date of ['31-10 -93','31/10/93','31.10.93','31-10'])assert.equal(sourceDateWithYear(date,'1993'),'31/10/1993');
  assert.throws(()=>sourceDateWithYear('31-10-93','1994'));
  assert.throws(()=>sourceDateWithYear('31-02-93','1993'));
  assert.throws(()=>sourceDateWithYear('31-10-93','93'));
});

test('compact truncated September date plus explicitly supplied full year reaches a chart',async()=>{
  const history=[{role:'user',text:'1990'},{role:'user',text:'6septem'},{role:'user',text:'2:10 AM'},{role:'user',text:'Jaipur Rajasthan'}];
  let calls=0;
  const answer=await openCalculationAnswer({...value,query:'Meri career kundli bataiye',history},{env,fetchImpl:async(_url,options)=>{
    const body=JSON.parse(options.body);
    if(++calls===1)return Response.json({choices:[{finish_reason:'tool_calls',message:{tool_calls:[{
      id:'short-month',type:'function',function:{name:'mcp__VedAstro__get_horoscope_predictions',arguments:JSON.stringify({subject:'self',birth_fields:{
        date:{message_index:1,text:'6septem',year_source:{message_index:0,text:'1990'}},
        time:{message_index:2,text:'2:10 AM'},place:{message_index:3,text:'Jaipur Rajasthan'}
      }})}
    }]}}]});
    assert.ok(JSON.parse(body.messages.at(-1).content).chart_factors);
    return Response.json({choices:[{finish_reason:'stop',message:{content:'Here is the calculated career reading.'}}]});
  }});
  assert.equal(calls,2);
  assert.deepEqual(answer.answer_reading_tools,['get_horoscope_predictions']);
  assert.equal(sourceDate('6septem 1990'),'6/9/1990');
  assert.throws(()=>sourceDate('31septem 1990'));
  assert.throws(()=>sourceDate('6se 1990'));
});
