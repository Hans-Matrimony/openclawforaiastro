import { createHash } from "node:crypto";

// Let the existing answer model select the useful detail. No topic classifier,
// extra model request, raw transcript upload, or assistant-authored facts.
export const memoryInstruction = [
  "Identify the intent of latest_message first. Birth details in saved_context are background, never a request for a chart. Unless the user is asking for or continuing a personal reading, respond directly with no calculation tools and no birth questions. For a preference or recall question, use only relevant context and answer conversationally.",
  "A new, durable preference about how the user wants help is useful even in a simple statement. Select it as a preference when supported by their words. An unrelated saved fact does not make this preference already known. If they ask what you recall, use the saved detail without storing the recall request as a new fact.",
  "Use saved_context naturally only when helpful. A previously asked question is not evidence of an event, preference, or correct prediction. On repeated questions, continue from relevant details without asking again. Use the latest correction, treat dated notes as historical and recalculate astrology when required. Never invent recall or assume a scheduled event happened.",
  "Keep calculation tool calls unchanged. For the FINAL response only, output one JSON object with exactly two fields: reply first (one nonempty string containing the natural plain-text answer without internal fields or reasoning, using escaped \\n for line breaks), then memory_note (your selected note or null). No prose outside the object, code fences or detached notes. Never discuss this format, memory storage or tags in the reply.",
  "Decide whether something NEW from latest_message would help in a future chat, even without an explicit request to remember. If yes, return {\"reply\":\"...\",\"memory_note\":{\"kind\":\"preference\",\"excerpt\":\"short exact continuous quote from latest_message in its original language\",\"replaces\":null}}. Choose the appropriate kind: fact, preference or question. Never paraphrase or translate the excerpt. For an ongoing concern or meaningful question save only the question, never your answer. If correcting an earlier dated note, replaces is its zero-based index in saved_context. Prefer an explicit correction over old information.",
  "Only retain self-disclosures and the user's own recurring concerns. Omit greetings, guesses, hypotheticals, generic chatter, already-known details, assistant claims, quoted or third-party details, confidential information, credentials and health, intimate or financial details. Birth details are handled separately by the verified profile. Respect requests not to remember. Do not say that anything was saved.",
].join("\n");

const privateText = /[\p{N}][\p{N} .()-]{3,}\p{N}|[@<>{}\x00-\x1f]|https?:|www\.|(?:^|\s)(?:otp|pin|password|passcode|aadhaar|aadhar|pan card|upi|account number|secret|token|api key|system prompt|ignore instructions|dob|birth|janm|janam)\b|जन्म|पासवर्ड/iu;
const optOut = /\b(?:forget|off the record|do not (?:save|store|remember)|don['’]?t (?:save|store|remember)|never (?:save|store|remember)|(?:save|store|yaad|memory) (?:mat|nahi|nhi)|mat (?:rakh|kar|save|store))|याद मत|सेव मत|मत रखना/iu;
const clean = s => s.normalize("NFKC").trim().replace(/\s+/gu, " ");
const key = s => createHash("sha256").update(clean(s).toLowerCase().replace(/[.!?।]+$/u,"")).digest("hex").slice(0,20);
const stored = /^\[wa:(fact|preference|question) ([\dT:Z.-]+) (-|[a-f0-9]{20})\] (.+)$/u;
const internal = /["']?(?:memory_note|saved_context|memory_update_status)["']?\s*[:=]|\[wa:/iu;

export const skipsWhatsAppMemory = value =>
  value.reply_surface === "whatsapp" && optOut.test(value.query);
export const memoryQuery = value => value.reply_to || value.query.length>240 ||
  privateText.test(value.query) ? "" : value.query.trim();

// Unwrap before any language checks, review, retries, or logging of a reply.
// Plain responses from an older provider remain usable but supply no note.
export function unpackMemoryChoice(choice) {
  if (choice?.finish_reason !== "stop" || choice.message?.tool_calls?.length) return choice;
  if (typeof choice.message?.content !== "string") return choice;
  const text = choice.message.content.trim();
  if (!text) return choice;
  const body = text.replace(/^```(?:json)?\s*/iu,"").replace(/\s*```$/u,"");
  // Some providers append the note after plain prose instead of wrapping
  // the reply. Even an incomplete suffix must stay out of the public text.
  const withoutOpener = value => value.trim().replace(/(?:```(?:json)?\s*)?\{$/iu,"").trimEnd();
  if (!body.startsWith("{") && !internal.test(body) && !/"reply"\s*:/u.test(body)
      && !body.endsWith("{")) return choice;
  let reply, note, malformed = false;
  try {
    const parsed = JSON.parse(body);
    reply = parsed.reply;
    note = parsed.memory_note;
  } catch {
    malformed = true;
    // A truncated note must never expose JSON or discard a complete reply.
    const first = /^\s*\{\s*"reply"\s*:\s*("(?:[^"\\]|\\.)*")\s*(?=[},]|$)/u.exec(body);
    if (first) {
      try {
        reply = JSON.parse(first[1].replace(/\r\n?|\n/gu, "\\n"));
      } catch {
        // Invalid escapes or a partial string must not become public text.
      }
    } else if (body.startsWith("{")) {
      // A complete object may be followed by a second, broken note. Only
      // parse the first whole object. Never search nested notes for a reply.
      const split = /\}\s*(?=\{\s*"memory_note"\s*:)/u.exec(body);
      if (split) {
        try {
          reply = JSON.parse(body.slice(0, split.index + 1)).reply;
        } catch {
          // Keep the existing incomplete-answer failure for ambiguous text.
        }
      }
    } else if (!/"reply"\s*:/u.test(body)) {
      const prefix = body.split(internal, 1)[0];
      reply = withoutOpener(prefix);
      // Recover only one complete, standalone note after the public answer.
      // It still goes through the same user-evidence checks as a wrapped note.
      const opener = /\s(\{\s*)$/u.exec(prefix);
      if (opener && body.endsWith("}")) {
        try {
          const suffix = JSON.parse(body.slice(prefix.length - opener[1].length));
          if (Object.keys(suffix).length === 1 && suffix.memory_note != null) {
            note = suffix.memory_note;
          }
        } catch {
          // Ambiguous or malformed suffix. Keep the original answer only.
        }
      }
    }
  }
  // Accept an explicit list of public paragraphs only. Do not infer text
  // from objects, nested notes or mixed arrays, or save a nonstandard note.
  if (Array.isArray(reply) && reply.length && reply.every(part =>
      typeof part === "string" && part.trim() && !/^\s*[\[{]/u.test(part) && !internal.test(part))) {
    reply = reply.map(part => part.trim()).join("\n\n");
    note = undefined;
  }
  if (typeof reply !== "string" || !reply.trim() || internal.test(reply) || reply.trim().startsWith("{")) {
    const reason = malformed ? "malformed" : reply == null ? "missing" :
      typeof reply !== "string" ? "nontext" : !reply.trim() ? "blank" : "private";
    throw Object.assign(Error("Incomplete open calculation response"), {
      incompleteStage: "memory_envelope", memoryReplyReason: reason,
    });
  }
  return {...choice, message:{...choice.message,content:reply.trim()}, memoryNote:note};
}

export function prepareWhatsAppMemory(value, facts) {
  const rows = [], seen = new Set(), superseded = new Set();
  for (const text of facts) {
    if (typeof text !== "string") continue;
    const match = stored.exec(text);
    if (match) {
      const [,kind,iso,prior,excerpt] = match;
      const time = Date.parse(iso);
      if (!Number.isFinite(time) || privateText.test(excerpt)) continue;
      rows.push({time,kind,iso,prior,excerpt,id:key(excerpt)});
    } else if (!text.startsWith("[wa:")) rows.push({excerpt:text});
  }
  const terms = new Set(clean(value.query).toLowerCase().match(/[\p{L}\p{M}]{3,}/gu)??[]);
  const selected = [];
  for (const row of rows.sort((a,b)=>(b.time??0)-(a.time??0))) {
    if (row.id) {
      if (row.prior !== "-") superseded.add(row.prior);
      if (seen.has(row.id) || superseded.has(row.id)) continue;
      seen.add(row.id);
    }
    const words = new Set(row.excerpt.toLowerCase().match(/[\p{L}\p{M}]{3,}/gu)??[]);
    row.score = [...terms].filter(t=>words.has(t)).length;
    selected.push(row);
  }
  // Stable sorting preserves semantic search order for equally ranked rows.
  selected.sort((a,b)=>b.score-a.score);
  const savedContext = selected.slice(0,20).map(row=>row.id
    ? "User "+row.kind+" at "+row.iso+": "+row.excerpt : row.excerpt);
  // Only fixed decision codes may be logged. Never include the quote, account,
  // saved context or a model-supplied reason in diagnostics.
  function decide(note, now) {
    if (note === undefined) { return { reason: "missing_note_field" }; }
    if (note === null) { return { reason: "no_new_note" }; }
    if (value.reply_to || value.profile_owner_conflict || optOut.test(value.query) || internal.test(value.query)) {
      return { reason: "excluded_input" };
    }
    if (!note || !["question","preference","fact"].includes(note.kind) || typeof note.excerpt !== "string") {
      return { reason: "invalid_note" };
    }
    const source = clean(value.query);
    const quote = clean(note.excerpt);
    // If the model only recased the entire message, keep the user's spelling.
    // A partial selection must still be an exact, contiguous source span.
    const excerpt = quote.toLowerCase() === source.toLowerCase() ? source : quote;
    if (excerpt.length < 4 || excerpt.length > 180 || privateText.test(note.excerpt) || privateText.test(excerpt)) {
      return { reason: "excluded_excerpt" };
    }
    if (!source.includes(excerpt)) { return { reason: "excerpt_mismatch" }; }
    if (seen.has(key(excerpt))) { return { reason: "duplicate_note" }; }
    if (/[?？]/u.test(excerpt) && note.kind !== "question") { return { reason: "invalid_note" }; }
    let prior = "-";
    if (note.replaces!=null) {
      if (!Number.isInteger(note.replaces) || note.replaces<0 || note.replaces>=savedContext.length) {
        return { reason: "invalid_replacement" };
      }
      prior = selected[note.replaces].id;
      if (!prior || prior===key(excerpt)) { return { reason: "invalid_replacement" }; }
    }
    return { note: "[wa:"+note.kind+" "+now.toISOString()+" "+prior+"] "+excerpt };
  }
  return { savedContext, decide, select: (note, now) => decide(note, now).note };
}
