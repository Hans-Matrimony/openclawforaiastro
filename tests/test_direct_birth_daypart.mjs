import test from 'node:test';
import assert from 'node:assert/strict';
import {matchingFormText} from '../extensions/reviewed-reading/direct/matching-text.mjs';
import {confirmedFormBirth, birthKey} from '../extensions/reviewed-reading/direct/birth-evidence.mjs';

test('explicit conversational dayparts assemble a source-backed birth form', () => {
  for (const [text, time] of [['Subah 3 baje','3:0'],['subah 3:30 baje','3:30'],['shaam 6 baje','18:0'],['morning 7','7:0'],['evening 8:15','20:15']]) {
    const form = matchingFormText(`18 April 1996\n${text}\nPlace: Jaipur Rajasthan`);
    assert.equal(birthKey(confirmedFormBirth(form))?.time, time, text);
  }
});
test('bare hours and ambiguous dayparts are not invented clock evidence', () => {
  for (const text of ['3 baje','raat 12 baje','subah 12 baje','subah 25 baje','subah 3:99 baje']) {
    assert.equal(confirmedFormBirth(matchingFormText(`18 April 1996\n${text}\nPlace: Jaipur Rajasthan`)), null, text);
  }
});
