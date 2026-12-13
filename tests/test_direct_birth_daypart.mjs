import test from 'node:test';
import assert from 'node:assert/strict';
import {matchingFormText} from '../extensions/reviewed-reading/direct/matching-text.mjs';
import {confirmedFormBirth, birthKey} from '../extensions/reviewed-reading/direct/birth-evidence.mjs';
import {sourceDate,sourceTime} from '../extensions/reviewed-reading/direct/source-engine.mjs';

test('a missing second birth-date slash keeps the exact day, month and year', () => {
  assert.equal(sourceDate('2/41997'), '2/4/1997');
  assert.equal(sourceDate('17/112002'), '17/11/2002');
  assert.equal(birthKey({date:'2/41997', time:'04:25', location_name:'Jaipur'})?.date, '1997-4-2');
  const related = confirmedFormBirth(matchingFormText('2/41997\nसुबह ४:२५ बजे\nPlace: Jaipur Rajasthan'));
  assert.equal(birthKey(related)?.date, '1997-4-2');
  for (const text of ['31/41997', '2/13997', '2/497', '2/41997 or 3/4/1997']) {
    assert.throws(() => sourceDate(text), /Invalid birth date/, text);
  }
});

test('explicit Hindi clocks preserve the supplied daypart through form intake and calculation', () => {
  for (const [text, expected] of [['सुबह ४:२५ बजे', '04:25'], ['शाम 6:15 बजे', '18:15']]) {
    assert.equal(sourceTime(text), expected);
    const birth = confirmedFormBirth(matchingFormText(`18 April 1996\n${text}\nPlace: Jaipur Rajasthan`));
    assert.ok(birth);
    assert.equal(sourceTime(birth.time), expected);
  }
  for (const text of ['रात्रि 4:25 बजे', 'सुबह 4:25 PM', 'शाम 6:75 बजे']) {
    assert.throws(() => sourceTime(text), /Invalid birth time/);
  }
});

test('spaced dates and meridiem-qualified hyphen clocks assemble a complete one-line form',()=>{
  const form=matchingFormText('18- 4-1996  3-20 pm  Vadnagar');
  assert.equal(birthKey(confirmedFormBirth(form))?.time,'15:20');
  assert.equal(birthKey(confirmedFormBirth(form))?.date,'1996-4-18');
  assert.equal(sourceDate('18- 4-1996'),'18/4/1996');
  assert.equal(sourceTime('3-20 pm'),'15:20');
  assert.throws(()=>sourceTime('3-20'));
  assert.equal(confirmedFormBirth(matchingFormText('18- 4-1996 3-20 Vadnagar')),null);
});

test('night qualifiers and spaced dates reach the calculation without a repeated AM/PM question',()=>{
  for(const text of ['8:30 ke timing ratri','ratri 8:30','8:30 baje raat','रात 8:30 बजे']) {
    assert.equal(sourceTime(matchingFormText(text)),'20:30',text);
    assert.equal(birthKey(confirmedFormBirth(matchingFormText(`18 04 1996\n${text}\nPlace: Jaipur Rajasthan`)))?.time,'20:30',text);
  }
  for(const text of ['ratri 12:30','raat 1:30','8:30 AM ratri','subah 8:30 ratri','ratri 8:300']) {
    assert.equal(matchingFormText(text),'',text);
  }
});

test('space-separated and attached night clocks retain supplied minutes', () => {
  for (const text of ['8 17 rat', '8 17 raat', '20:17rat']) {
    assert.equal(sourceTime(matchingFormText(text)), '20:17', text);
    assert.equal(sourceTime(text), '20:17', text);
  }
  for (const text of ['8 75 rat', '8 17 rat or morning', '12 17 rat', '8 17 2001'])
    assert.throws(() => sourceTime(text), text);
});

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
test('conflicting AM/PM cannot be partially rewritten into usable evidence', () => {
  for (const text of ['subah 3:30 PM','subah 3 PM','shaam 6 AM','subah 3 baje PM']) {
    assert.equal(matchingFormText(`18 April 1996\n${text}\nPlace: Jaipur Rajasthan`), '', text);
  }
  for (const text of ['subah 3:30 AM','subah 3:30 baje AM']) {
    assert.equal(birthKey(confirmedFormBirth(matchingFormText(`18 April 1996\n${text}\nPlace: Jaipur Rajasthan`)))?.time, '3:30');
  }
});
test('minute tokens are consumed completely rather than silently truncated', () => {
  for (const [text, expected] of [['subah 3:5 baje','3:5'],['subah 3.30 baje','3:30'],['shaam 6.45','18:45']]) {
    assert.equal(birthKey(confirmedFormBirth(matchingFormText(`18 April 1996\n${text}\nPlace: Jaipur Rajasthan`)))?.time, expected);
  }
  for (const text of ['subah 3:300 baje','subah 3:30:20','morning 12:30','shaam 0:30','subah 3:99']) {
    assert.equal(confirmedFormBirth(matchingFormText(`18 April 1996\n${text}\nPlace: Jaipur Rajasthan`)), null, text);
  }
});
test('all supported hours and minutes preserve exact daypart time', () => {
  for (const [part, offset] of [['subah',0],['shaam',12]]) {
    for (let hour=1; hour<=11; hour++) for (let minute=0; minute<60; minute++) {
      for (const separator of [':','.']) {
        const form = matchingFormText(`18 April 1996\n${part} ${hour}${separator}${minute} baje\nPlace: Jaipur Rajasthan`);
        assert.equal(birthKey(confirmedFormBirth(form))?.time, `${hour+offset}:${minute}`);
      }
    }
  }
});
test('ordinary clock prefixes cannot establish malformed or uncertain birth times', () => {
  for (const text of ['3:30:20 AM','3:300 AM','3:30 PMM','3:30 AM ya PM','3:30 AM or PM','3:30 AM/PM']) {
    const form = `18 April 1996\n${text}\nPlace: Jaipur Rajasthan`;
    assert.equal(confirmedFormBirth(form), null, text);
    assert.equal(confirmedFormBirth(matchingFormText(form)), null, text);
  }
  for (const text of ['3:30 AM','15:30','3:30 PM.']) {
    assert.ok(confirmedFormBirth(matchingFormText(`18 April 1996\n${text}\nPlace: Jaipur Rajasthan`)), text);
  }
});
