import assert from 'node:assert/strict';
import test from 'node:test';
import { indiaPlace } from '../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs';

void test('state-first addresses reuse the exact existing town point', () => {
  for (const [town, variants] of [
    ['Jamnagar Gujarat', ['gujrat jamnagar', 'Gujarat, Jamnagar']],
    ['Lucknow Uttar Pradesh', ['Uttar Pradesh Lucknow', 'UP Lucknow']],
    ['Jaipur Rajasthan', ['Rajasthan Jaipur']],
  ]) {
    const expected = indiaPlace(town);
    assert.ok(expected, town);
    for (const value of variants) assert.deepEqual(indiaPlace(value), expected, value);
  }
});

void test('state-first lookup retains conflicting and unknown locality qualifiers', () => {
  for (const value of ['Gujarat Jamnagar Bihar', 'Gujarat unknown village Jamnagar', 'Gujarat Jamnagar unknown village']) {
    assert.ok(!indiaPlace(value), value);
  }
  assert.deepEqual(indiaPlace('Jamnagar'), indiaPlace('Jamnagar Gujarat'));
  assert.deepEqual(indiaPlace('Bihar Jamnagar'), indiaPlace('Jamnagar Bihar'));
  assert.notDeepEqual(indiaPlace('Bihar Jamnagar'), indiaPlace('Jamnagar Gujarat'));
});
