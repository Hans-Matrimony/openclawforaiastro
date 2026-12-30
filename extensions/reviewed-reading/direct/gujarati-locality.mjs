const gujaratiPlace = /તાલુક|જિલ્લ|જન્મ\s*સ્થ(?:ળ|ાન)|પ[િી]ન\s*કોડ|પોસ્ટ[-\s]*(?:[ઓઑ]ફ[િી]સ|કોડ|નું નામ)|ગામ(?:નું|માં|ના|ની)|નજીક(?:નું|ના|ની|નો)\s*(?:ગામ|શહેર)|જન્મ.{0,45}શહેર|શહેર.{0,45}જન્મ/u;
const mixedPlace = /\b(?:taluka|tehsil|district|zila|jila|pincode|post office|birthplace|birth place|janam[- ]sthaan|gaon|village)\b|\b(?:shehar|shahar|sheher)\b.{0,60}\bjan[a]?m\b|तहसील|जन्मस्थान|ज़?िला/iu;
const request = /[?？]|જણાવશો|જણાવો|લખશો|લખો|કહેશો|કહો|બતાવો|મોકલો|\b(?:share|provide|confirm|bataiye)\b/iu;
const anotherPerson = /(?:^|[^\p{L}\p{M}])(?:દીકર|પુત્ર|પતિ|પત્ની|ભાઈ|બહેન|તેમન[ાીો]|સાથી|पत्नी|पति|बेटी|बेटे)|\b(?:wife|husband|partner|son|daughter|brother|sister|his|her|uska|uski)\b/iu;
const postOffice = /પોસ્ટ[-\s]*(?:[ઓઑ]ફ[િી]સ|નું નામ)|ડાકઘર|\b(?:post office|daak ghar|dak ghar)\b|डाक\s*घर/iu;
const pin = /(?<!\p{N})[1-9૧-૯][\d૦-૯]{5}(?!\p{N})/u;
const birthForm = /(?:જન્મ\s*સ્થ(?:ળ|ાન)|birth\s*place|place of birth|janam[- ]sthaan|जन्मस्थान)\s*[:：][ \t]*(?:\n|$)/iu;
const identifier = /જન્મ|નામ|પ[િી]ન\s*કોડ|તાલુક|જિલ્લ|પોસ્ટ|નજીક|કયા ગામ|કયું ગામ/u;

function locationQuestion(text) {
  // A blank intake form or a statement followed by an unrelated question
  // is not a request to disambiguate a previously supplied locality.
  if (birthForm.test(text)) return false;
  return text.split(/[.!।\n]|(?<=[?？])/u).some(sentence =>
    request.test(sentence) && (mixedPlace.test(sentence) ||
      (gujaratiPlace.test(sentence) && identifier.test(sentence))));
}

// Match the birth tool's history window. A PIN can justify a first
// post-office clarification, but should not restart the entire intake.
export function repeatedGujaratiLocality(value) {
  if (value.reply_surface !== "whatsapp" || value.profile_owner_conflict ||
      value.profile_update_status === "needs_confirmation") return false;
  const turns = [...(value.history ?? []).slice(-20), {role: "user", text: value.query}];
  let answers = 0, gujarati = false, pending = false, office = false;
  let lastAnswer = -Infinity;
  for (const [index, turn] of turns.entries()) {
    const text = String(turn.text ?? "").trim();
    if (anotherPerson.test(text)) {
      answers = 0;
      gujarati = pending = office = false;
      continue;
    }
    if (postOffice.test(text)) office = true;
    if (turn.role === "assistant") {
      pending = locationQuestion(text);
      if (pending && gujaratiPlace.test(text)) gujarati = true;
    } else if (turn.role === "user") {
      if (pending && text && !/[?？]$/u.test(text) &&
          !/^(?:ok(?:ay)?|yes|no|હા|ના|બરાબર|સમજાયું|ઠીક)[.!।]*$/iu.test(text)) {
        answers++;
        lastAnswer = index;
      }
      pending = false;
    }
  }
  return gujarati && answers >= 2 && turns.length - 1 - lastAnswer <= 4 &&
    (!pin.test(value.query) || office);
}

// This is called only after the calculator failed to resolve the same
// person's location and the draft still asks a location question.
export function withoutRepeatedLocality(reply, language) {
  if (!locationQuestion(reply) && !birthForm.test(reply)) return reply;
  if (language === "english") return "I still couldn't locate the exact birthplace, so I can't give a reliable chart reading yet. You don't need to repeat those details.";
  if (language === "hindi") return "जन्मस्थान की सटीक पहचान नहीं हो पाई, इसलिए अभी सही कुंडली बनाना संभव नहीं है। वही जानकारी दोबारा भेजने की ज़रूरत नहीं है।";
  if (language === "hinglish") return "Janmasthaan ki sahi pehchaan nahi ho paayi, isliye abhi kundli banana mumkin nahi hai. Wahi details dobara bhejne ki zaroorat nahi hai.";
  return "તમે આપેલી વિગતો પરથી જન્મસ્થળનું ચોક્કસ સ્થાન મળી શક્યું નથી, એટલે હાલ સાચી કુંડળી બનાવી શકાતી નથી. એ જ વિગતો ફરી મોકલવાની જરૂર નથી.";
}
