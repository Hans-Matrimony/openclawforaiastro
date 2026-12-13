import {userEventDate} from './user-event-date.mjs';

export function acceptsPracticalOffer({query, history, reply_to: quoted}) {
  const answer = String(query ?? '').normalize('NFKC').trim();
  if (!/^(?:yes|yeah|sure|(?:ji\s+)?haa+n?|(?:जी\s+)?हा[ँं])[\s.!।]*$/iu.test(answer)) return false;

  const prior = quoted ?? history?.at(-1);
  if (prior?.role !== 'assistant') return false;
  const question = String(prior.text ?? '').normalize('NFKC').trim().split(/(?<=[.!।?？])\s+/u).at(-1);
  if (!/[?？]$/u.test(question)) return false;
  const offer = /\b(?:would you like|do you want|kya aap|chah(?:te|ti|enge|engi))\b|क्या आप|चाहेंगे|चाहेंगी/iu;
  const practicalStep = /\b(?:practical|concrete|first|next)\s+(?:step|kadam)\b|(?:व्यावहारिक|ठोस|पहला|अगला)\s+कदम/iu;
  const competingOffer = /\b(?:astro(?:logy|logical)|horoscope|kund(?:a)?li|chart|dasha|prediction|predict|forecast|when will|kab|paywall|payment|subscription|birth details|janam samay)\b|कुंडली|कुण्डली|जन्म|दशा|भविष्य|भुगतान/iu;
  return offer.test(question) && practicalStep.test(question) && !competingOffer.test(question);
}

export function isBusinessDiagnosis(query) {
  const text = String(query ?? '').normalize('NFKC').replace(/\s+/gu, ' ').trim();
  const chartRequest = /\b(?:astrolog(?:y|ical)|horoscope|kund(?:a)?li|chart|dasha|planet|transit|prediction|predict|when will|kab)\b|कुंडली|कुण्डली|पत्रिका|राशी|ज्योतिष|ग्रह|दशा|गोचर|कधी|कब|भविष्य|मिळेल का/iu;
  if (chartRequest.test(text)) return false;
  const diagnosticQuestion = /(?:\b(?:what (?:could|might) be (?:the )?reason|why (?:am I|is my|are my)|ky[aa]* (?:vajah|wajah|reason) (?:ho sakti|ho sakta))\b|काय कारण असू शकत[ें]|असं का होतंय|याचं कारण काय)/iu;
  const businessShortfall = /(?:\b(?:orders?|customers?|clients?|sales|inquiries|enquiries|bookings?)\b[^.!?]{0,45}\b(?:down|fallen|dropped|slow|low|few|kam)\b|\b(?:fewer|not getting|not enough|too few)\s+(?:new\s+)?(?:orders?|customers?|clients?|inquiries|enquiries|bookings?|work)\b|(?:काम|ग्राहक|ऑर्डर)[^.!?।]{0,65}(?:मिळत नाही|मिळत नाहीत|कमी (?:आहे|झाले|झाली|झाल्या)))/iu;
  return diagnosticQuestion.test(text) && businessShortfall.test(text);
}

export const practicalInstruction =
  "\n\n# Practical next step\nThe current question asks for a practical action, not a new chart reading or prediction. Give one or two concrete, reversible steps relevant to the user's stated goal. Use history for their circumstances, not as proof that past predictions are true. An earlier request to just listen or avoid advice applied to that earlier turn; the current explicit request for a step takes precedence. Do not continue an earlier tiredness conversation instead of answering the current goal. Do not repeat planets, dashas, predicted future years, or a reading/verdict format. You may refer to a concrete event date supplied by the user without predicting its outcome. Do not advise delaying applications, rejecting opportunities or avoiding a job change because of astrology. Do not call chart tools for this request. Keep the answer brief and leave any friendly question to the companion stage.\n";

export function repeatsPrediction(reply, query = '') {
  // Rejecting astrology as a basis for a practical decision is not a reading.
  // Only exempt the explicit negation; subsequent predictions remain visible.
  reply = reply.replace(/\b(?:do not|don't) base your (?:job|career) decision on (?:a |your )?(?:horoscope|kundli)\b/giu, '');
  return (/\b20\d{2}\b/u.test(reply) && !userEventDate(reply, query)) || /\b(?:dasha|antardasha|Jupiter|Saturn|Rahu|Ketu|kundli|horoscope)\b|\bjob\s+change\s+(?:mat|nahi)\b/i.test(reply);
}

export function practicalFallback(value) {
  if (["hi", "hindi"].includes(value.language)) {
    return /\b(?:career|job|naukri)\b/i.test(value.query)
      ? "अपने लक्ष्य वाले पद की ज़रूरतों से अपने कौशल की तुलना कीजिए और सीवी में संबंधित काम स्पष्ट लिखिए। नौकरी बदलने का निर्णय ऑफर, वेतन और अपनी परिस्थिति देखकर लीजिए।"
      : "अपना मुख्य लक्ष्य और उसके रास्ते की एक रुकावट लिखिए। उसे दूर करने के लिए एक छोटा, व्यावहारिक कदम चुनिए जिसका नतीजा आप जाँच सकें।";
  }
  if (/\b(?:career|job|naukri)\b/i.test(value.query)) {
    return value.language === "hinglish"
      ? "Apne target role ki requirements se apni skills compare kijiye aur CV mein relevant projects aur results saaf likhiye. Suitable openings par apply karke options samajhiye; job change ka decision offer, salary aur apni situation dekhkar lijiye."
      : "Compare your skills with the requirements of your target role and highlight relevant projects and results in your CV. Explore suitable openings; base a job change on the offer, pay and your circumstances.";
  }
  return value.language === "hinglish"
    ? "Abhi apna sabse zaroori goal aur usmein aa rahi ek rukawat likhiye. Us rukawat ke liye ek chhota, practical kadam chuniye jiska result aap check kar sakein."
    : "Write down your main goal and one obstacle. Choose a small, practical step whose result you can check.";
}
