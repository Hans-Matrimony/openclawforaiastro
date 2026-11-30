// D16 formula and vehicle scope: PVR Narasimha Rao, sections 6.2.13 and 6.3.
// https://www.vedicastrologer.org/articles/vedic_astro_textbook.pdf
// Rasi + D16 eligibility is an explicit product interpretation policy, not
// a validated event probability or guaranteed purchase date.
const SIGNS=['Aries','Taurus','Gemini','Cancer','Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn','Aquarius','Pisces'];
const LORDS=['Mars','Venus','Mercury','Moon','Sun','Mercury','Venus','Mars','Jupiter','Saturn','Saturn','Jupiter'];

export function shodasamsaSign(longitude) {
 if(!Number.isFinite(longitude)||longitude<0||longitude>=360)throw Error('Invalid D16 longitude');
 const sign=Math.floor(longitude/30),part=Math.floor((longitude%30)/1.875);
 return ((sign%3)*4+part)%12;
}

export function vehicleDivisionalChart(natal,checkedLongitude) {
 const ascendantLongitude=natal.chart.ascendant.longitude;
 if(!Number.isFinite(ascendantLongitude)||Math.floor(ascendantLongitude/30)!==natal.ascendant)
  throw Error('Conflicting vehicle ascendant');
 // Ascendant is supplied to four decimals. Do not choose a D16 side from a
 // rounded value at a division boundary. Planet positions are recalculated.
 if(Math.min(ascendantLongitude%1.875,1.875-ascendantLongitude%1.875)<0.00011)
  throw Error('Vehicle ascendant is on an unresolved D16 boundary');
 const ascendant=shodasamsaSign(ascendantLongitude),planets=new Map();
 for(const [name,planet] of natal.planets) {
  const longitude=checkedLongitude(name);
  if(Math.abs(((longitude-planet.longitude+540)%360)-180)>0.011)
   throw Error('Vehicle planet conflicts with birth timestamp');
  const sign=shodasamsaSign(longitude);
  planets.set(name,{...planet,house:(sign-ascendant+12)%12+1});
 }
 return {ascendant,planets};
}

const primaryLink=period=>period.owns_houses.includes(4)||period.occupies_houses.includes(4)||
 (period.aspect_nature==='support'&&period.aspects_houses.includes(4));

export function vehiclePeriodBasis(natal,divisional,major,minor,relevance,rule) {
 const rasiMajor=relevance(major,natal,rule),rasiMinor=relevance(minor,natal,rule);
 const d16Major=relevance(major,divisional,rule),d16Minor=relevance(minor,divisional,rule);
 const fourthLord=LORDS[(natal.ascendant+3)%12];
 return {eligible:(primaryLink(rasiMajor)||primaryLink(rasiMinor))&&(primaryLink(d16Major)||primaryLink(d16Minor)),
  basis:{method:'rasi-fourth-d16-v1',event:'vehicle_purchase',
   rasi_fourth_lord:{lord:fourthLord,adverse_natal_condition:natal.planets.get(fourthLord).adverse},
   rasi_fourth_link:{major:primaryLink(rasiMajor),minor:primaryLink(rasiMinor)},
   d16:{method:'parasara-shodasamsa-v1',ascendant_sign:SIGNS[divisional.ascendant],fourth_lord:LORDS[(divisional.ascendant+3)%12],
    major:d16Major,minor:d16Minor,fourth_link:{major:primaryLink(d16Major),minor:primaryLink(d16Minor)}}}};
}
