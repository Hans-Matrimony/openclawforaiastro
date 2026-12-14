import assert from 'node:assert/strict';
import { test } from 'node:test';
import { geocode } from '../extensions/reviewed-reading/direct/assets/dev-v2/engine.mjs';
import { indiaPlace, indiaVillagePlace } from '../extensions/reviewed-reading/direct/assets/dev-v2/india-place-lookup.mjs';
import { sourceReading } from '../extensions/reviewed-reading/direct/source-engine.mjs';

void test('LGD village reaches the chart source when the existing lookup has no match', async () => {
  const input = 'Chandvadi, Satara';
  assert.equal(indiaPlace(input), undefined);
  const point = geocode(input);
  assert.equal(point?.name, 'Chandvadi');
  assert.equal(point.tzOffset, '+05:30');
  assert.ok(point.latitude > 17.9 && point.latitude < 18.1);
  assert.ok(point.longitude > 73.7 && point.longitude < 73.9);
  const chart = await sourceReading('get_horoscope_predictions', {
    birth_date: '1990-02-15', birth_time: '09:35', location_name: input,
  }, null, {rawSource: true});
  assert.deepEqual(JSON.parse(chart.content[0].text).birth_chart.location_used, point);
});

void test('India village lookup preserves legacy points and rejects conflicting qualifiers and namesakes', () => {
  const nisare = 'Nisare, Patan, Malharpeth post office';
  assert.deepEqual(geocode(nisare), indiaPlace(nisare));
  assert.equal(geocode('London')?.tzOffset, '+00:00');
  assert.equal(indiaVillagePlace('Chandvadi, Satara, Gujarat'), null);
  assert.equal(indiaVillagePlace('Marathwadi, Patan, Satara'), null);
  assert.equal(indiaVillagePlace('Amdanga'), null);
  assert.equal(indiaVillagePlace('Fictional Missing Village, Satara'), null);
});

void test('Arniyapanth resolves to the LGD village point with its district', async () => {
  const point = indiaVillagePlace('Arniya Panth, Chittorgarh');
  assert.equal(point?.name, 'Arniya Panth');
  assert.equal(geocode('Arniyapanth, Udaipur'), null);
  for (const input of ['Arniyapanth, Chittorgarh', 'अरनिया पंथ,चित्तौड़गढ़']) {
    assert.deepEqual(geocode(input), point);
    const chart = await sourceReading('get_horoscope_predictions', {
      birth_date: '1990-02-15', birth_time: '04:00', location_name: input,
    }, null, {rawSource: true});
    assert.deepEqual(JSON.parse(chart.content[0].text).birth_chart.location_used, point);
  }
});

void test('Telimura resolves to Teliamura and respects supplied place qualifiers', async () => {
  const point = geocode('Teliamura, Khowai, Tripura');
  assert.equal(point?.name, 'Teliamura');
  assert.deepEqual(geocode('Telimura'), point);
  assert.deepEqual(geocode('Telimura, Khowai, Tripura'), point);
  assert.equal(geocode('Telimura, Assam'), null);
  const chart = await sourceReading('get_horoscope_predictions', {
    birth_date: '1990-02-15', birth_time: '05:00', location_name: 'Telimura',
  }, null, {rawSource: true});
  assert.deepEqual(JSON.parse(chart.content[0].text).birth_chart.location_used, point);
});

void test('Baishpatra reuses the Bankura village point for the Bengali spelling', async () => {
  const point = indiaVillagePlace('Baishpatra, Sarenga, Bankura');
  assert.equal(point?.name, 'Baishpatra');
  assert.deepEqual(geocode('বাইশ পাতড়া জেলা বাঁকুড়া'), point);
  assert.deepEqual(geocode('Baispatra, Bankura'), point);
  assert.equal(geocode('বাইশ পাতড়া জেলা পুরুলিয়া'), null);
  assert.equal(geocode('বাইশ পাঁচড়া জেলা বাঁকুড়া'), null);
  const chart = await sourceReading('get_horoscope_predictions', {
    birth_date: '1990-02-15', birth_time: '20:00', location_name: 'বাইশ পাতড়া জেলা বাঁকুড়া',
  }, null, {rawSource: true});
  assert.deepEqual(JSON.parse(chart.content[0].text).birth_chart.location_used, point);
});

void test('Gauri Jagdish and Kamijala use their mapped village points', async () => {
  const gauri = indiaVillagePlace('Gauri Jagdish, Kushinagar, UP');
  assert.equal(gauri?.name, 'Gauri Jagdish');
  assert.deepEqual(geocode('Gauri Gajdish, Kushinagar, U.P.'), gauri);
  assert.deepEqual(geocode('तमकुहीरोड Gauri जगदीश, Kushinagar, UP'), gauri);
  assert.equal(geocode('Tamkuhi Road, Kushinagar, UP')?.name, 'Tamkuhi Road');
  assert.equal(geocode('Gauri Jagdish, Bihar'), null);
  const kamijla = indiaVillagePlace('Kamijla, Viramgam, Ahmedabad, Gujarat');
  assert.equal(kamijla?.name, 'Kamijla');
  assert.deepEqual(geocode('Kamijala Gav'), kamijla);
  assert.deepEqual(geocode('Kamijala, Viramgam, Ahmedabad, Gujarat'), kamijla);
  assert.equal(geocode('Kamijala, Viramgam, Madhya Pradesh'), null);
  for (const input of ['Gauri Jagdish, Tamkuhi Road, Kushinagar', 'Kamijala Gav']) {
    const chart = await sourceReading('get_horoscope_predictions', {
      birth_date: '1990-02-15', birth_time: '20:00', location_name: input,
    }, null, {rawSource: true});
    assert.deepEqual(JSON.parse(chart.content[0].text).birth_chart.location_used, geocode(input));
  }
});

void test('Killa Pardi resolves to the Pardi town point without a postcode', async () => {
  const point = geocode('Pardi, Valsad');
  assert.ok(point);
  assert.deepEqual(geocode('Killa-Pardi, Valsad'), point);
  assert.deepEqual(geocode('Killa Pardi, Valsad, Gujarat, 396125'), point);
  assert.equal(geocode('Killa Pardi, Valsad, 396001'), null);
  const chart = await sourceReading('get_horoscope_predictions', {
    birth_date: '1990-02-15', birth_time: '20:00', location_name: 'Killa Pardi, Valsad',
  }, null, {rawSource: true});
  assert.deepEqual(JSON.parse(chart.content[0].text).birth_chart.location_used, point);
});
