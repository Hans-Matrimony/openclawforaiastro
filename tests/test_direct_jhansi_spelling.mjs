import assert from 'node:assert/strict';
import test from 'node:test';
import {indiaPlace} from '../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs';

void test('state-qualified Jhansi spelling variants retain its existing coordinates', () => {
  const expected=indiaPlace('Jhansi Uttar Pradesh');
  assert.ok(expected);
  for(const query of ['UP jhasie','Jhasie Uttar Pradesh','UP Jhansi']) {
    assert.deepEqual(indiaPlace(query),expected,query);
  }
  const separatePlace = indiaPlace('Jhasi');
  assert.equal(separatePlace.latitude, 27.27984);
  assert.equal(separatePlace.longitude, 79.52403);
  assert.notDeepEqual(indiaPlace('Jhasi Uttar Pradesh'), expected);
  for(const query of ['Jhasie','Jhasie Bihar','UP Jhasie Bihar','Unknown village UP Jhasie']) {
    assert.ok(!indiaPlace(query),query);
  }
});
