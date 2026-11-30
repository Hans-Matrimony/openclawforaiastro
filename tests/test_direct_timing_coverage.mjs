import test from 'node:test';
import assert from 'node:assert/strict';
import {dasamsaSign,careerDivisionalChart} from '../extensions/reviewed-reading/direct/assets/dev-v2/career-timing.mjs';
import {calculateEventTiming} from '../extensions/reviewed-reading/direct/assets/dev-v2/event-timing.mjs';
import {get_horoscope_predictions} from '../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs';
import {projectedTiming} from '../extensions/reviewed-reading/direct/event-window-evidence.mjs';
import {plannedEvidence} from '../extensions/reviewed-reading/direct/planned-reading.mjs';

test('D10 matches published example 17 and division boundaries',()=>{
 // Mercury 10 degrees Gemini -> Virgo; Jupiter 19 degrees Scorpio -> Capricorn.
 assert.equal(dasamsaSign(70),5);
 assert.equal(dasamsaSign(229),9);
 assert.equal(dasamsaSign(2.999999),0);
 assert.equal(dasamsaSign(3),1);
 assert.equal(dasamsaSign(30),9);
 for(const bad of [-1,360,NaN,Infinity])assert.throws(()=>dasamsaSign(bad));
});

test('expanded career window retains its D10 basis and cannot be relabeled as a vehicle window',t=>{
 const now=new Date('2026-11-30T08:00:00Z');
 t.mock.timers.enable({apis:['Date'],now});
 const row=JSON.parse(get_horoscope_predictions({birth_date:'18/10/1998',birth_time:'06:35',location_name:'Jaipur, India'}).content[0].text);
 const timing=calculateEventTiming(row,{topic:'career',asOf:now});
 assert.equal(timing.method,'pilot-dasha-divisional-jupiter-v2');
 assert.equal(timing.windows[0].from,'2027-01-25');
 assert.equal(timing.windows[0].to,'2027-06-25');
 assert.equal(timing.windows[0].basis.minor.relevant,false);
 assert.equal(timing.windows[0].basis.career.minor.relevant,true);
 assert.deepEqual(timing.windows[0].basis.career.minor.occupies_houses,[6]);
 const valid=projectedTiming({event_timing:timing},'career');
 assert.equal(valid.selected.from,'2027-01');
 const broken=structuredClone(timing);delete broken.windows[0].basis.career;
 assert.equal(projectedTiming({event_timing:broken},'career').selected,undefined);
 const vehicle=structuredClone(timing);vehicle.topic='vehicle';vehicle.windows.forEach(w=>w.topic='vehicle');
 assert.equal(projectedTiming({event_timing:vehicle},'vehicle').selected,undefined);
});

test('career chart-factor requests receive D10 evidence separately from natal strengths',async t=>{
 const now=new Date('2026-11-30T08:00:00Z');t.mock.timers.enable({apis:['Date'],now});
 const raw=get_horoscope_predictions({birth_date:'18/10/1998',birth_time:'06:35',location_name:'Jaipur, India'}).content[0].text;
 const plan={parts:[{id:'q1',question:'D10 aur current dasha?',topic:'career',subject:'self',capability:'chart_factors'}]};
 const [entry]=await plannedEvidence({},plan,[raw],{timingEnabled:true,now,calculate:calculateEventTiming});
 assert.equal(entry.checked_evidence.chart_type,'Rasi/D1');
 const d10=entry.checked_evidence.divisional_charts.D10;
 assert.equal(d10.ascendant_sign,'Libra');
 assert.deepEqual(d10.minor.occupies_houses,[6]);
 assert.equal(entry.checked_evidence.active_periods.minor.lord,d10.minor.lord);
 assert.ok(entry.interpretation_limits.some(s=>s.includes('never relabel them as D10')));
});

test('D10 refuses rounded boundary ascendants and inconsistent planet positions',()=>{
 const natal={ascendant:0,chart:{ascendant:{longitude:3}},planets:new Map([['Sun',{longitude:10}]])};
 assert.throws(()=>careerDivisionalChart(natal,()=>10),/boundary/);
 natal.chart.ascendant.longitude=3.1;
 assert.throws(()=>careerDivisionalChart(natal,()=>15),/conflicts/);
 assert.throws(()=>careerDivisionalChart(natal,()=>NaN),/conflicts/);
});

test('timing coverage accounts for every sampled day and projects D10 without inventing windows',()=>{
 const row=JSON.parse(get_horoscope_predictions({birth_date:'18/10/1998',birth_time:'06:35',location_name:'Jaipur, India'}).content[0].text);
 for(const topic of ['career','vehicle','marriage','relationship','property','money']) {
  const timing=calculateEventTiming(row,{topic,asOf:new Date()});
  assert.notEqual(timing.status,'unavailable',timing.reason);
  const c=timing.coverage;
  assert.equal(c.sampled_days,c.missing_period_days+c.no_topic_period_link_days+c.age_excluded_days+c.divisional_link_excluded_days+c.no_jupiter_activation_days+c.candidate_days);
  assert.ok(c.candidate_days>=c.accepted_intervals*28);
  assert.equal(timing.windows.length,Math.min(3,c.accepted_intervals));
  const projected=projectedTiming({event_timing:timing},topic);
  assert.deepEqual(projected.calculation_coverage,c);
  if(topic==='career') {
   assert.equal(timing.current_period_basis.career.method,'parasara-dasamsa-v1');
   assert.equal(timing.current_period_basis.career.scope,'career_period_context_not_event_prediction');
   if(!projected.selected)assert.deepEqual(projected.current_period_basis.career,timing.current_period_basis.career);
  }
 }
});
