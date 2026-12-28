import { isTextChat } from "./text-surface.mjs";
import { eventWindowReplyIssue } from "./event-window-evidence.mjs";
import { currentResponseLanguage, englishReplyMismatch, responseScriptIssue } from "./response-language.mjs";

const model = "deepseek/deepseek-v4-flash";

// Only the authenticated caller's account is eligible. Never match a suffix,
// profile name, quoted message, or phone number in the customer's text.
export function flashPilot(value, env) {
  if (!isTextChat(value) || (value.input_mode && value.input_mode !== "text")) return false;
  return [env.ASTROFRIEND_FLASH_TEXT_ACCOUNT, env.ASTROFRIEND_FLASH_TEXT_ACCOUNT_2].some(
    account => typeof account === "string" && /^\+91[6-9]\d{9}$/.test(account) &&
      [account, account.slice(1), account.slice(3)].includes(value.user_id),
  );
}

function usable(choice, body, value, unknownTime) {
  const message = choice?.message;
  if (choice?.finish_reason === "tool_calls") {
    if (body.tool_choice === "none" || !Array.isArray(message?.tool_calls) ||
        !message.tool_calls.length) return false;
    return message.tool_calls.every(call => {
      const name = call.function?.name;
      if (!call.id || !body.tools?.some(tool => tool.function.name === name)) return false;
      const args = JSON.parse(call.function.arguments);
      return args && typeof args === "object" && !Array.isArray(args);
    });
  }
  const text = message?.content;
  if (choice?.finish_reason !== "stop" || message?.tool_calls?.length ||
      typeof text !== "string" || !text.trim()) return false;
  const language = currentResponseLanguage(value);
  if (responseScriptIssue(text, { ...value, language }) ||
      (language === "english" && englishReplyMismatch(text))) return false;
  if (/^(?:Meera|Aarav|Assistant):|\b(?:event timing tool|birth_fields|calculate_event_timing|user message)\b/imu.test(text)) return false;
  const results = body.messages.filter(row => row.role === "tool").map(row => JSON.parse(row.content));
  const timing = results.findLast(result => result?.event_timing?.selected)?.event_timing;
  if (timing && /20\d{2}/u.test(text) && eventWindowReplyIssue(text, timing)) return false;
  if (!timing && /20\d{2}|[0-9०-९]\s*(?:saal|mahine|years?|months?|साल|महीने)/iu.test(text)) return false;
  const chart = results.some(row => row?.chart_factors || row?.event_timing || row?.date_only_planet_signs?.length);
  if (!chart && /\b(?:dasha|mahadasha|antardasha|shani|rahu|ketu|saturn|jupiter|dhaiya|venus|shukra|budh|surya|guru|mangal|chandra|mercury|moon|mars)\b|दशा|शनि|राहु|केतु|गुरु|शुक्र|बुध|सूर्य|मंगल|चंद्र/iu.test(text)) return false;
  if ((unknownTime || (value.birth?.date && value.birth?.location_name && value.birth?.time)) &&
      /(?:birth details|birth time|janam ka samay|janm samay|जन्म समय|जन्म विवरण)[^.!।\n]{0,100}(?:\?|bata|share|bhej|provide|pata kar|बताइ|भेज)/iu.test(text)) return false;
  return true;
}

export function withFlashPilot(value, env, signal, unknownTime, generate) {
  if (!flashPilot(value, env)) return generate;
  // Request-local state. Reuse the existing tool loop, call budget and memory.
  let remaining = 3;
  return async body => {
    if (body.review || remaining <= 0) return generate(body);
    remaining--;
    const [system, ...rest] = body.messages;
    const guidance = [
      system.content,
      "For ordinary conversation give a direct supportive response without chart claims. Use calculate_event_timing for personal timing. Use only returned evidence for the requested person. Never repeat saved fields or include internal tool names or speaker labels.",
      unknownTime && "The caller already said their birth time is unknown. Use only broad date-only evidence for them. Do not ask again or give event dates.",
      "Match the user's language and script throughout including the verdict. Translate examples. Keep Roman Hindi in Latin letters. Use the assistant identity for your grammar and respect the user's gender. Use no emojis.",
    ].filter(Boolean).join("\n");
    const timeout = AbortSignal.timeout(12000);
    try {
      const choice = await generate({
        ...body, messages: [{ ...system, content: guidance }, ...rest],
      }, model, signal ? AbortSignal.any([signal, timeout]) : timeout);
      signal?.throwIfAborted();
      if (usable(choice, body, value, unknownTime)) return choice;
    } catch {
      signal?.throwIfAborted();
    }
    remaining = 0;
    return generate(body);
  };
}
