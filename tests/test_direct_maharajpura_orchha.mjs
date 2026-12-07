import assert from 'node:assert/strict';
import test from 'node:test';
import { indiaPlace } from '../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs';

test('Orchha qualifier selects its village and preserves the Tikamgarh namesake', () => {
  const point = {name:'Maharajpura',latitude:25.3347561,longitude:78.5731888,tzOffset:'+05:30'};
  for (const query of ['Maharajpura Orchha','Maharajpura Orchha Tikamgarh','Maharajpura Orchha Niwari Madhya Pradesh','महाराजपुरा ओरछा टीकमगढ़']) {
    assert.deepEqual(indiaPlace(query), point, query);
  }
  assert.equal(indiaPlace('Maharajpura Orchha Uttar Pradesh'), null);
  assert.equal(indiaPlace('Maharajpura'), null);
  assert.equal(indiaPlace('Maharajpura Tikamgarh'), null);
});
