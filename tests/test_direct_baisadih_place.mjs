import assert from 'node:assert/strict';
import test from 'node:test';
import { indiaPlace } from '../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs';

void test('Baisadih retains its mapped point with verified Piro and postal qualifiers', () => {
  const expected = { name: 'Baisādih', latitude: 25.27234, longitude: 84.38025, tzOffset: '+05:30' };
  for (const input of ['Baisadih Bhojpur Bihar', 'Baisadih Piro Bhojpur Bihar 802207', 'Baisa Dih Piro Bihar', 'Baisadih PS Piro']) {
    assert.deepEqual(indiaPlace(input), expected, input);
  }
  for (const input of ['Baisadih Piro Bhojpur Bihar 999999', 'Baisadih Piro Rajasthan']) assert.ok(!indiaPlace(input), input);
});
