// Parasara D10: PVR Narasimha Rao, Vedic Astrology: An Integrated Approach,
// section 6.2.10, example 17. This calculates chart context, not a job date.
// https://www.vedicastrologer.org/articles/vedic_astro_textbook.pdf
const SIGNS=['Aries','Taurus','Gemini','Cancer','Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn','Aquarius','Pisces'];
const LORDS=['Mars','Venus','Mercury','Moon','Sun','Mercury','Venus','Mars','Jupiter','Saturn','Saturn','Jupiter'];

export function dasamsaSign(longitude) {
 if(!Number.isFinite(longitude)||longitude<0||longitude>=360)throw Error('Invalid D10 longitude');
 const sign=Math.floor(longitude/30),part=Math.floor((longitude%30)/3);
 return (sign+(sign%2===0?0:8)+part)%12;
}

export function careerDivisionalChart(natal,checkedLongitude) {
 const longitude=natal.chart.ascendant.longitude;
 if(!Number.isFinite(longitude)||longitude<0||longitude>=360||Math.floor(longitude/30)!==natal.ascendant)
  throw Error('Conflicting career ascendant');
 if(Math.min(longitude%3,3-longitude%3)<0.00011)
  throw Error('Career ascendant is on an unresolved D10 boundary');
 const ascendant=dasamsaSign(longitude),planets=new Map();
 for(const [name,planet] of natal.planets) {
  const exact=checkedLongitude(name);
  if(!Number.isFinite(exact)||Math.abs(((exact-planet.longitude+540)%360)-180)>0.011)
   throw Error('Career planet conflicts with birth timestamp');
  const sign=dasamsaSign(exact);
  planets.set(name,{...planet,house:(sign-ascendant+12)%12+1});
 }
 return {ascendant,planets};
}

export function careerPeriodContext(divisional,major,minor,relevance,rule) {
 return {method:'parasara-dasamsa-v1',scope:'career_period_context_not_event_prediction',
  ascendant_sign:SIGNS[divisional.ascendant],tenth_lord:LORDS[(divisional.ascendant+9)%12],
  // adverse_natal_condition remains a Rasi condition, never D10 dignity.
  major:relevance(major,divisional,rule),minor:relevance(minor,divisional,rule)};
}
