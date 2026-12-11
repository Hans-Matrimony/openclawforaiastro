import assert from 'node:assert/strict';
import test from 'node:test';
import { sourceTime, sourceReading } from '../extensions/reviewed-reading/direct/source-engine.mjs';
import { birthKey } from '../extensions/reviewed-reading/direct/birth-evidence.mjs';
import { openCalculationAnswer } from '../extensions/reviewed-reading/direct/open-calculation-adapter.mjs';

test('explicit Punjabi clock dayparts are accepted without reasking or guessing', async () => {
  for (const [input, expected] of [
    ['6ਵਜੇ ਸਵੇਰੇ', '06:00'], ['ਸਵੇਰੇ ੬ ਵਜੇ', '06:00'],
    ['ਸਵੇਰੇ ੭:੧੫ ਵਜੇ', '07:15'], ['8.30ਵਜੇ ਸ਼ਾਮ', '20:30'], ['ਸ਼ਾਮ ੮ ਵਜੇ', '20:00'],
  ]) {
    assert.equal(sourceTime(input), expected, input);
    assert.ok(birthKey({date:'18/10/1998', time:input, location_name:'Amritsar'}));
  }
  for (const input of ['4ਵਜੇ', 'ਸਵੇਰੇ', '12ਵਜੇ ਸਵੇਰੇ', '13ਵਜੇ ਸਵੇਰੇ', '6:75ਵਜੇ ਸਵੇਰੇ', 'ਸਵੇਰੇ 6ਵਜੇ ਸ਼ਾਮ', '6ਵਜੇ ਸਵੇਰੇ PM', '6 ਜਾਂ 7ਵਜੇ ਸਵੇਰੇ']) {
    assert.throws(() => sourceTime(input), /Invalid birth time/, input);
  }
  const result = await sourceReading('get_horoscope_predictions', {}, {date:'18/10/1998', time:'6ਵਜੇ ਸਵੇਰੇ', location_name:'Amritsar'});
  assert.ok(result);
});

test('Punjabi user-authored clock reaches the actual source calculator in two model turns', async () => {
  let calls = 0;
  const result = await openCalculationAnswer({
    user_id:'synthetic_punjabi_clock', query:'ਮੇਰੇ ਬਾਰੇ ਦੱਸੋ', language:'punjabi',
    birth:{date:'18/10/1998', time:'', location_name:'Amritsar'},
    history:[{role:'user',text:'6ਵਜੇ ਸਵੇਰੇ'}],
  }, {
    env:{OPENROUTER_API_KEY:'fixture',ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED:'0'},
    makeMemory:()=>({read:async()=>[],write:async()=>assert.fail('No writes')}),
    fetchImpl:async(_url,options)=>{
      const body=JSON.parse(options.body);
      if (++calls===1) return Response.json({choices:[{finish_reason:'tool_calls',message:{tool_calls:[{
        id:'chart',type:'function',function:{name:'mcp__VedAstro__get_horoscope_predictions',arguments:JSON.stringify({subject:'self',birth_fields:{time:{message_index:0,text:'6ਵਜੇ ਸਵੇਰੇ'}}})},
      }]}}]});
      assert.equal(calls,2);
      const evidence=JSON.parse(body.messages.findLast(m=>m.role==='tool').content);
      assert.ok(evidence.chart_factors);
      assert.notEqual(evidence.status,'needs_birth_details');
      return Response.json({choices:[{finish_reason:'stop',message:{content:'ਤੁਹਾਡੇ ਜਨਮ ਵੇਰਵਿਆਂ ਅਨੁਸਾਰ ਦੇਖ ਰਹੀ ਹਾਂ।'}}]});
    },
  });
  assert.equal(calls,2);
  assert.equal(result.answer_outcome,'answered');
  assert.ok(result.answer_reading_tools.includes('get_horoscope_predictions'));
});
