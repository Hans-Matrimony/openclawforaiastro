import test from 'node:test';
import assert from 'node:assert/strict';
import { directFailureCategory } from '../extensions/reviewed-reading/direct-route.mjs';
import { openCalculationFailureStage } from '../extensions/reviewed-reading/direct/open-calculation-adapter.mjs';
import { unpackMemoryChoice } from '../extensions/reviewed-reading/direct/whatsapp-memory.mjs';

test('unusable WhatsApp memory envelope has a fixed diagnostic without changing caller error', () => {
  for (const content of ['{"memory_note":null}', '{"reply":"[wa:fact fictional]"}', '{"reply":"unfinished']) {
    assert.throws(() => unpackMemoryChoice({finish_reason:'stop',message:{content}}), error => {
      assert.equal(openCalculationFailureStage(error), 'incomplete_memory_envelope');
      assert.equal(directFailureCategory(Object.assign(error,{code:'open_calculation_failed'})), 'model_reply_incomplete');
      return true;
    });
  }
  const other = Object.assign(Error('Incomplete open calculation response'), {incompleteStage:'arbitrary text'});
  assert.equal(openCalculationFailureStage(other), 'incomplete_answer');
});

test('open calculation failures preserve operational categories instead of generic upstream errors', () => {
  const wrapped = message => Object.assign(new Error(message), {code:'open_calculation_failed'});
  assert.equal(directFailureCategory(wrapped('Open calculation factual review failed')), 'conversation_review_failed');
  assert.equal(directFailureCategory(wrapped('Open calculation needs more evidence than the turn budget permits')), 'tool_loop_limit');
  assert.equal(directFailureCategory(wrapped('Open calculation model-call limit')), 'model_call_limit');
  assert.equal(directFailureCategory(wrapped('Incomplete open calculation review')), 'model_reply_incomplete');
  assert.equal(directFailureCategory(Object.assign(wrapped('timed out'), {name:'TimeoutError'})), 'generation_timeout');
  assert.equal(directFailureCategory(wrapped('private unknown error')), 'open_calculation_failed');
});

test('operational categories distinguish incomplete output, context and loop limits', () => {
  for (const [message,category] of [
    ['Incomplete direct reply','model_reply_incomplete'],
    ['Missing direct reply','model_reply_missing'],
    ['Direct context too large','context_too_large'],
    ['Direct tool loop did not converge','tool_loop_limit'],
    ['Timing reading requires the period schedule','period_evidence_missing'],
  ]) assert.equal(directFailureCategory(new Error(message)),category);
  assert.equal(directFailureCategory({name:'TimeoutError'}),'generation_timeout');
  assert.equal(directFailureCategory({code:'model_http_429'}),'model_http_429');
  assert.equal(directFailureCategory({code:'conversation_review_failed'}),'conversation_review_failed');
});
test('unknown messages and codes cannot leak prompts or upstream payloads', () => {
  assert.equal(directFailureCategory({message:'private prompt and provider secret',code:'model_http_503 private secret'}),'generation_failed');
  assert.equal(directFailureCategory(null),'generation_failed');
  assert.equal(directFailureCategory({message:'constructor'}),'generation_failed');
});
