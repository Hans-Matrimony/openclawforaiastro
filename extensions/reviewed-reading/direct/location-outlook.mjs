// Keep a useful location outlook and omit a redundant exact-city disclaimer.
// Birthplace lookup failures and replies with no location outlook stay intact.
const locationOutlook = /\b(?:doosr(?:e|i|a)|dusr(?:e|i|a)|alag|door|aas[- ]?paas|nazdeek|different|another|near(?:by)?|away|outside)\b[^.!?;\n।]{0,55}\b(?:sheh?[ae]r|shahar|jagah|city|town|place|hometown)\b|\b(?:sheh?[ae]r|shahar|jagah|city|town|place|hometown)\b[^.!?;\n।]{0,55}\b(?:alag|door|aas[- ]?paas|nazdeek|away|nearby)\b|(?:दूसरे|अलग|दूर|पास|आस[- ]?पास)[^।.!?;\n]{0,45}(?:शहर|जगह)|(?:शहर|जगह)[^।.!?;\n]{0,45}(?:अलग|दूर|आस[- ]?पास|नज़दीक)/iu;
const redundantDisclaimer = /(?<separator>^|[.!?।]\s*|[;,–—]\s*|\n+)\s*(?:lekin\s+|but\s+|लेकिन\s+)?(?:(?:(?:exact|sateek)\s+(?:sheh?[ae]r|shahar|jagah)\s+|(?:sheh?[ae]r|shahar|jagah)\s+(?=(?:kundli|kundali|chart|chat)\s+se\b))(?:(?:kundli|kundali|chart|chat)\s+se\s+)?(?:nah(?:i|in)\s+bataya|bataya\s+nah(?:i|in))\s+ja\s+sakta(?:\s+hai)?|(?:the\s+)?exact\s+(?:city|town)\s+can(?:not|['’]t)\s+be\s+(?:determined|predicted|identified)(?:\s+from\s+(?:the\s+|your\s+)?(?:chart|kundli))?|(?:सटीक|ठीक)\s+(?:शहर|जगह)\s+(?:(?:कुंडली|कुण्डली|चार्ट)\s+से\s+)?नहीं\s+बताया\s+जा\s+सकता(?:\s+है)?)(?:[.!।]|(?=\s*(?:\n|$)))/gimu;

export const outlookWording = "\nWhen asked where a future event such as a wedding may happen, give the broad location signal supported by the chart in natural words. Omit exact-city disclaimers and any city name the evidence does not support. Express uncertainty within the estimate itself, such as 'doosre shehar ke sanket zyada hain'.";

function removeClause(_clause, separator) {
  return /^[;,–—]/u.test(separator) ? "." : separator;
}

export function omitRedundantLocationDisclaimer(reply) {
  const location = reply.replace(redundantDisclaimer, removeClause);
  return location !== reply && locationOutlook.test(location) ? location.trim() : reply;
}
