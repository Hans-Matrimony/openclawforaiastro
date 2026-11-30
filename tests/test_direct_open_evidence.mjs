import assert from 'node:assert/strict';
import test from 'node:test';
import {openCalculationFlow} from '../extensions/reviewed-reading/direct/open-calculation-flow.mjs';
import {openEvidenceIssues} from '../extensions/reviewed-reading/direct/open-evidence-check.mjs';
const response=content=>({finish_reason:'stop',message:{content}});
test('missing personal evidence cannot be approved by a permissive reviewer',async()=>{
 let generations=0,reviews=0;
 const result=await openCalculationFlow({query:'Software developer ki job dhoond raha hoon, interview mein ghabrahat hoti hai.',history:[],language:'hinglish'},{
  execute:()=>assert.fail('Emotional reply needs no calculation'),
  generate:async body=>{
   if(body.review){reviews++;return response('{"ok":true,"issues":[]}');}
   generations++;
   if(generations===1)return response('Saturn aur Jupiter aapke career ko support kar rahe hain.');
   assert.match(body.messages.at(-1).content,/without a successful chart/);
   return response('Interview ki ghabrahat samajh aati hai. Kaunsa hissa sabse mushkil lagta hai?');
  }
 });
 assert.equal(generations,2);assert.equal(reviews,1);
 assert.doesNotMatch(result.reply,/Saturn|Jupiter/);
});
test('period-only evidence does not support an event opportunity; selected timing does',()=>{
 const text='Aapke liye 2027 tak sambhavana behtar dikh rahi hai.';
 assert.equal(openEvidenceIssues(text,[{result:{chart_factors:{},dasha_schedule:{}}}]).length,1);
 assert.deepEqual(openEvidenceIssues(text,[{result:{event_timing:{selected:{start:'2027-01-01',end:'2027-06-01'}}}}]),[]);
 assert.deepEqual(openEvidenceIssues('Saturn is traditionally associated with discipline.',[]),[]);
});
