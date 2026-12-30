import assert from 'node:assert/strict';
import test from 'node:test';
import { indiaPlace } from '../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs';
import { geocode, get_horoscope_predictions } from '../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs';

void test('a state and district before a labelled village retain the exact settlement', () => {
  for (const [state, district, village] of [
    ['Rajasthan', 'Dausa', 'Kheriya'],
    ['Bihar', 'Saharsa', 'Bargaon'],
    ['Madhya Pradesh', 'Chhindwara', 'Ghoti'],
    ['Madhya Pradesh', 'Betul', 'Rathipur'],
  ]) {
    const input = [state, district, 'district village', village].join(' ');
    const expected = indiaPlace([village, district, state].join(' '));
    assert.ok(expected);
    assert.deepEqual(geocode(input), expected, input);
    assert.deepEqual(geocode('Village ' + [village, district, state].join(', ')), expected);
    assert.notDeepEqual(geocode(input), geocode(district));
    const birth = { birth_date: '05/06/1995', birth_time: '21:15', location_name: input };
    assert.ok(get_horoscope_predictions(birth));
  }
  assert.deepEqual(geocode('RJ Dausa district village Kheriya'), geocode('Kheriya Dausa Rajasthan'));
});

void test('district-first lookup cannot drop missing, conflicting, or extra location details', () => {
  for (const input of [
    'Bihar Dausa district village Kheriya',
    'Rajasthan Alwar district village Kheriya',
    'Rajasthan district village Kheriya',
    'Rajasthan Dausa district village NotARealVillage',
    'Rajasthan Jaipur district village NotARealVillage',
    'Rajasthan Dausa district village Unknown Jaipur',
    'Village NotARealVillage, Jaipur, Rajasthan',
    'Rajasthan Dausa district village Kheriya Bihar',
    'Rajasthan Dausa district village Kheriya or Ghoti',
    'Rajasthan Dausa district village Kheriya district village Ghoti',
  ]) assert.ok(!geocode(input), input);
});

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
