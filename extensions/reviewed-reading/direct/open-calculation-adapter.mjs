import { birthKey, confirmedFormBirth } from "./birth-evidence.mjs";
import { chartFactorEvidence } from "./chart-factor-evidence.mjs";
import { ignoresMemory } from "./context.mjs";
import { projectedTiming } from "./event-window-evidence.mjs";
import { matchingFormText } from "./matching-text.mjs";
import { createModelRequest } from "./model-request.mjs";
import { withFlashPilot } from "./flash-pilot.mjs";
import { openCalculationFlow } from "./open-calculation-flow.mjs";
import { omitRedundantLocationDisclaimer } from "./location-outlook.mjs";
import { dateOnlyBirthOutlook, selectedBirthTimeUnknown, selfBirthTimeUnknown } from "./unknown-birth-time.mjs";
import { splitReadingBubbles } from "./pilot-bubbles.mjs";
import { explicitPreferenceMemory } from "./preference-memory.mjs";
import { memoryQuery, prepareWhatsAppMemory, skipsWhatsAppMemory, unpackMemoryChoice } from "./whatsapp-memory.mjs";
import { profileOwnershipConflict } from "./profile-ownership.mjs";
import { sourceDate, sourceTime } from "./source-engine.mjs";
import { confirmedSavedPlace, confirmedUserPlace, samePlaceReference, selfPlaceSource } from "./self-place-source.mjs";
import { splitTimeEvidence } from "./split-time-evidence.mjs";
import { createTools } from "./tools.mjs";
import { userSourceText } from "./user-source-text.mjs";

// Keep a generated opening range/reason together when it fits the normal
// first-bubble budget; subsequent verdict and follow-up paragraphs stay intact.
// Presentation never adds, reverses or infers a chart conclusion.
const otherPerson = /\b(?:partner|wife|husband|girlfriend|boyfriend|friend|mother|father|sister|brother|daughter|son|pati|patni|dost|bete|beti|bhai|behen|uski|uska|unki|unka|his|her|their)\b|बेट[ाीे]|पत्नी|पति|बहन|भाई|उसक[ाीे]|उनक[ाीे]/iu;
const ownershipTopic = /\b(?:birth|dob|born|janm|janam|kundli|chart|shaadi|shadi|marriage|career|job|naukri|naam|name)\b|जन्म|कुंडली|शादी|नाम/iu;
const ownDeclaration = /\b(?:my|meri|mera|mere|apni)\s+(?:birth|janm|janam|kundli|chart|shaadi|shadi|marriage|career|job|naukri)\b|मेर[ाीे]\s+(?:जन्म|कुंडली|शादी)|अपनी\s+(?:जन्म|कुंडली)/iu;

function mayPersistSelfEvidence(turns, sourceIndex) {
  const source = turns[sourceIndex]?.text ?? "";
  if (otherPerson.test(source)) return false;
  for (let index = sourceIndex; index >= 0; index--) {
    const turn = turns[index];
    if (!turn) continue;
    const text = turn.text.trim();
    if (turn.role === "assistant") {
      if (otherPerson.test(text) && ownershipTopic.test(text) &&
          /(?:share|provide|send|give|details|bataye|batao|bhej|बताइए|बताएं)/iu.test(text)) return false;
      continue;
    }
    if (otherPerson.test(text) && (ownershipTopic.test(text) || text.split(/\s+/u).length <= 3)) return false;
    if (ownDeclaration.test(text)) return true;
  }
  return true;
}

export function formatOpenCalculationBubbles(reply, tools = []) {
  if (tools.length) reply = omitRedundantLocationDisclaimer(reply);
  const paragraphs = reply.split(/\n\s*\n/u);
  if (!tools.includes("calculate_event_timing") || paragraphs.length < 2 || /```|https?:\/\/|(?:^|\n)\s*\||^\s*[\[{]/u.test(reply)) {
    return splitReadingBubbles(reply);
  }
  // A final verdict and follow-up sometimes arrive in one paragraph. Split
  // only a complete explicitly prefixed verdict followed by a question.
  const last = paragraphs.at(-1);
  const merged = /^(?<verdict>(?:\*\*)?(?:haan|nahi|yes|no)\b[^?\n]*?[.!](?:\*\*)?)\s+(?<followup>[^.!?\n]+\?)$/iu.exec(last);
  if (merged) {
    paragraphs.splice(-1, 1, merged.groups.verdict, merged.groups.followup);
  }
  // Repair only the observed favorable Hinglish shape: an explicit Haan
  // attached to a dated favorable opening, with a separate reason and question
  // but no verdict paragraph. This restates the existing expressed direction.
  // Never manufacture No, a date or a conclusion from an absent window.
  const first = paragraphs[0];
  const existingVerdict = paragraphs.slice(1).some((part) => /^(?:\*\*)?(?:haan|nahi|yes|no)\b/iu.test(part));
  if (paragraphs.length >= 3 && !existingVerdict && !/\b(?:nahi|nahin|not|mat|na)\b/iu.test(first) && /\?\s*$/u.test(paragraphs.at(-1)) &&
      /^Haan,\s+[^?\n]*20\d{2}[^?\n]*\b(?:samay behtar dikh raha hai|sambhavana behtar dikh rahi hai|sambhavana achhi dikh rahi hai)[.!]$/iu.test(first)) {
    paragraphs[0] = first.replace(/^Haan,\s+/iu, "").replace(/^\p{L}/u, (letter) => letter.toUpperCase());
    paragraphs.splice(-1, 0, "Haan, is dauran sambhavana behtar dikh rahi hai.");
  }
  return [
    splitReadingBubbles(paragraphs[0], 45),
    ...paragraphs.slice(1).map((paragraph) => splitReadingBubbles(paragraph)),
  ].join("\n\n");
}

// Fixed categories only: never log provider bodies, drafts or birth details.
export function openCalculationFailureStage(error) {
  if (error?.message === "Incomplete open calculation response" && error.incompleteStage === "memory_envelope") {
    return "incomplete_memory_envelope";
  }
  if (["AbortError", "TimeoutError"].includes(error?.name)) {
    return "timeout";
  }
  if (error instanceof SyntaxError) {
    return "invalid_model_json";
  }
  return (
    {
      "Open calculation model unavailable": "model_unavailable",
      "Incomplete open calculation response": "incomplete_answer",
      "Empty open calculation answer": "empty_answer",
      "Incomplete open calculation review": "incomplete_review",
      "Open calculation factual review failed": "review_rejected",
      "Open calculation model-call limit": "model_call_limit",
      "Open calculation needs more evidence than the turn budget permits": "turn_budget",
    }[error?.message] ?? "generation_failed"
  );
}

export async function openCalculationWithMemory(value, options) {
  const { env, makeMemory, fetchImpl, signal } = options;
  let memory = null,
    savedContext = [],
    memoryUpdateStatus = null;
  const whatsapp = value.reply_surface === "whatsapp";
  const enabled = env.ASTROFRIEND_CONVERSATION_MEMORY_ENABLED === "1" &&
    !ignoresMemory(value.query) && !skipsWhatsAppMemory(value) &&
    !(whatsapp && (value.profile_owner_conflict || profileOwnershipConflict(value)));
  let prepared;
  if (enabled) {
    try {
      memory = makeMemory(value.user_id, { env, fetchImpl, signal, surface: value.reply_surface });
      const facts = whatsapp ? await memory.read(memoryQuery(value)) : await memory.read();
      savedContext = Array.isArray(facts) ? facts : [];
      if (whatsapp) {
        prepared = prepareWhatsAppMemory(value, savedContext);
        savedContext = prepared.savedContext;
      }
    } catch {
      signal?.throwIfAborted();
      if (whatsapp) console.warn("[wa-memory] read_unavailable");
    }
  }
  const preference = whatsapp ? null : explicitPreferenceMemory(value);
  if (preference) {
    memoryUpdateStatus = "unavailable";
    if (enabled) {
      try {
        memory ??= makeMemory(value.user_id, { env, fetchImpl, signal, surface: value.reply_surface });
        await memory.write(preference);
        savedContext.unshift(preference);
        memoryUpdateStatus = "saved";
      } catch {
        signal?.throwIfAborted();
      }
    }
  }
  return openCalculationAnswer(value, { ...options, memory, savedContext, memoryUpdateStatus, prepared });
}

export async function openCalculationAnswer(
  value,
  {
    env,
    fetchImpl = fetch,
    makeTools = createTools,
    memory,
    prepared,
    savedContext = [],
    memoryUpdateStatus,
    signal,
    now = () => new Date(),
    redact = (text) => text,
  } = {},
) {
  // Treat the chart and its timing windows as one observation, even when
  // a conversation turn crosses a calendar or planetary period boundary.
  const asOf = now();
  const ownerConflict = profileOwnershipConflict(value);
  if (ownerConflict) {
    // Quarantine only this request. Never mutate the saved profile or use a
    // partner's chart as self; exact user-authored self fields can still resolve.
    value = {
      ...value,
      birth: null,
      user_name: ownerConflict.claimed_self_name,
      user_gender: "unknown",
      profile_owner_conflict: ownerConflict,
    };
  }
  const usage = [],
    toolRunners = new Map();
  let transportCalls = 0;
  const requestModel = createModelRequest({
    fetchImpl,
    enabled: true,
    takeCall: () => {
      if (transportCalls >= 8) {
        throw Error("Open calculation model-call limit");
      }
      transportCalls++;
    },
    // Reserve room for final drafting/review after a single transient rejection.
    canCall: () => transportCalls < 6,
  });
  // Retain source-checked fragments only for this request. Completing the time
  // in a later tool call must not discard an already checked date.
  const selfBirth = { ...value.birth };
  const birthFields = {};
  const birthTurns = [...(value.history ?? []).slice(-20), {role:"user",text:value.query}];
  const unknownSelfTime = selfBirthTimeUnknown(birthTurns);
  const canExportBirth = !ownerConflict && ["web", "app"].includes(value.reply_surface);
  const model =
    env.ASTROFRIEND_READING_WRITER_MODEL ||
    env.ASTROFRIEND_CONVERSATION_MODEL ||
    env.VEDASTRO_DIRECT_MODEL;
  const run = async (name, args) => {
    if (name === "calculate_event_timing" && ["finance", "finances", "income"].includes(args.topic)) {
      // Normalize model argument vocabulary, never change the user's question
      // or ask them to choose an internal engine category.
      args = { ...args, topic: "money" };
    }
    if (
      name === "calculate_event_timing" &&
      (!["marriage", "relationship", "career", "money", "property", "vehicle"].includes(
        args.topic,
      ) ||
        (["vehicle", "property"].includes(args.topic) && args.event !== "purchase"))
    ) {
      return {
        status: "retry_arguments",
        reason:
          "Invalid calculation arguments, not a missing timing window. Retry with a supported topic key: marriage, relationship, career, money, property, vehicle. For car/vehicle or property buying use topic vehicle/property and event purchase exactly.",
      };
    }
    const subject = args.subject;
    if (
      [
        "calculate_event_timing",
        "mcp__VedAstro__get_horoscope_predictions",
        "mcp__VedAstro__get_current_transits",
      ].includes(name) &&
      !["self", "other"].includes(subject)
    ) {
      return {
        status: "retry_arguments",
        reason:
          "Select subject self or other from the requested person in the conversation. This is a missing tool argument, not missing user details; do not ask the user to repeat their birth form.",
      };
    }
    let contextualPlace = null;
    if (subject === "self" && (value.profile_update_status === "needs_confirmation" ||
        /^(?:ha|han|haan|yes|ji|जी|हाँ|हां)[.!।]*$/iu.test(value.query.trim()))) {
      const keys = Object.keys(args.birth_fields ?? {});
      const { indiaPlace } = await import("./assets/dev-v2/india-place-lookup.mjs");
      const placeOnly = birthKey(selfBirth) && keys.every(key => key === "place");
      if (placeOnly) contextualPlace = confirmedUserPlace(value, indiaPlace);
      if (value.profile_update_status === "needs_confirmation" && (!placeOnly ||
          (!contextualPlace && !confirmedSavedPlace(value, selfBirth.location_name, indiaPlace)))) {
        return {
          status: "confirmation_required",
          reason: "Use an already established reading subject and ask only about a genuinely unresolved field. Keep internal profile checks out of the reply.",
        };
      }
    }
    if (contextualPlace) {
      // Apply the already affirmed correction to this calculation only.
      args = { ...args, birth_fields: { ...args.birth_fields, place: contextualPlace } };
    } else if (subject === "self" && selfBirth.location_name) {
      const { geocode } = await import("./assets/dev-v2/engine.mjs");
      const place = selfPlaceSource(value, selfBirth.location_name, geocode);
      if (place && (!args.birth_fields?.place ||
          args.birth_fields.place.text?.trim().toLowerCase() === selfBirth.location_name.trim().toLowerCase())) {
        // Feed exact user text through the existing field evidence path. This
        // changes only this calculation, never the authenticated saved profile.
        args = { ...args, birth_fields: { ...args.birth_fields, place } };
        contextualPlace = place;
      }
    }
    let proof = value.query;
    if (
      subject === "other" &&
      args.birth_fields === undefined &&
      Number.isInteger(args.birth_message_index) &&
      args.birth_message_index >= 0
    ) {
      const message = (value.history ?? []).slice(-20)[args.birth_message_index];
      if (message?.role !== "user") {
        return {
          status: "retry_arguments",
          reason:
            "The selected birth_message_index is not a user-authored message. Inspect the indexed conversation and select the user's actual birth form or use birth_fields. Do not treat this argument error as missing birth details or ask the user to repeat them.",
        };
      }
      proof = message.text;
    }
    // Preserve user provenance while accepting ordinary comma-separated forms.
    // Both this boundary and createTools must receive the same normalized proof.
    if (subject === "other") {
      if (args.birth_form_text !== undefined) {
        if (
          typeof args.birth_form_text !== "string" ||
          !args.birth_form_text.trim() ||
          !proof.includes(args.birth_form_text) ||
          /\b(?:not|wrong|incorrect|galat|example|suppose|assume|imagine|guessed)\b/i.test(proof)
        ) {
          return {
            status: "retry_arguments",
            reason:
              "Copy birth_form_text exactly from the selected user message, or use birth_fields with exact text and source indices. Never use assistant text, examples or negated values. This is an argument correction; the user has not necessarily omitted any details, so inspect the conversation before asking them anything.",
          };
        }
        proof = args.birth_form_text;
      }
      proof = matchingFormText(proof);
    }
    const copiedFields = {},
      unavailableFields = new Set();
    // Self tools deliberately prefer the authenticated profile. If it contains
    // an unresolved place, a model's location_name alone would be discarded.
    // Request source-backed field arguments instead of reporting that the new
    // user-supplied place failed a lookup that never actually used it.
    if (
      subject === "self" &&
      selfBirth.location_name &&
      !args.birth_fields?.place &&
      args.location_name &&
      args.location_name !== selfBirth.location_name
    ) {
      const { geocode } = await import("./assets/dev-v2/engine.mjs");
      if (!geocode(selfBirth.location_name)) {
        return {
          status: "retry_arguments",
          reason:
            "The saved birthplace is unresolved. location_name alone does not replace the self profile. Retry using birth_fields.place with the exact user-authored birthplace text and message_index. Keep the saved date and time. This is an argument correction, not a failed lookup of the new place; do not ask the user to repeat it.",
        };
      }
    }
    if (["self", "other"].includes(subject) && args.birth_fields !== undefined) {
      const fields = [];
      for (const field of ["date", "time", "place"]) {
        let selected = args.birth_fields?.[field];
        let autoTimePeriod = false;
        if (selected === undefined) {
          fields.push(null);
          continue;
        }
        const source =
          selected?.message_index === -1 ||
          selected?.message_index === (value.history ?? []).slice(-20).length
            ? { role: "user", text: value.query }
            : Number.isInteger(selected?.message_index) && selected.message_index >= 0
              ? (value.history ?? []).slice(-20)[selected.message_index]
              : null;
        const copiedText = source?.role === "user" && userSourceText(source.text, selected?.text);
        if (
          source?.role !== "user" ||
          typeof selected?.text !== "string" ||
          !selected.text.trim() ||
          /[\r\n;]/.test(selected.text) ||
          !copiedText ||
          ((field !== "time" || selected.availability !== "unavailable") &&
            /\b(?:not|wrong|incorrect|galat|example|suppose|assume|imagine|guessed)\b/i.test(
              source.text,
            ))
        ) {
          return {
            status: "retry_arguments",
            field,
            reason:
              "The selected birth field is not an exact substring of the selected user message, or that message is not usable evidence. Correct birth_fields." +
              field +
              " with its exact text and the index of the user message that actually contains it. Do not combine different messages into one field. This is a tool argument error, not evidence that the user omitted the detail; inspect the supplied conversation before asking them anything.",
          };
        }
        selected = { ...selected, text: copiedText };
        // An explicit user statement can close an unavailable time without
        // supplying a clock or reopening the form. It never replaces a value.
        if (field === "time" && selected.availability === "unavailable") {
          if (!selectedBirthTimeUnknown(selected.text)) {
            return { status: "retry_arguments", field, reason: "Use unavailable only when the user explicitly says the time is unknown. Preserve any time or range they supplied." };
          }
          unavailableFields.add(field);
          continue;
        }
        copiedFields[field === "place" ? "location_name" : field] = selected.text.trim();
        if (field === "place" && subject === "self" && selected.qualifier_sources === undefined &&
            typeof selfBirth.location_name === "string" && /\b(?:janam|janm|paida)\b|जन्म|पैदा/iu.test(source.text)) {
          const supplied = copiedFields.location_name;
          const placeOnly = supplied.replace(/\s+(?:main|mein|में)[.!?]?$/iu, "");
          // A Hindi birth statement can end in "in [place]". Reuse the
          // authenticated value only when that exact place was repeated.
          if (placeOnly !== supplied && placeOnly.toLowerCase() === selfBirth.location_name.trim().toLowerCase()) {
            const { geocode } = await import("./assets/dev-v2/engine.mjs");
            if (geocode(selfBirth.location_name)) copiedFields.location_name = selfBirth.location_name;
          }
        }
        if (field === "place" && selected.qualifier_sources !== undefined) {
          const qualifiers = selected.qualifier_sources;
          if (!Array.isArray(qualifiers) || qualifiers.length < 1 || qualifiers.length > 4) {
            return {status:"retry_arguments",field:"place",reason:"Use one to four exact user-authored district/state/taluka sources for the same village or town."};
          }
          for (const qualifier of qualifiers) {
            const history = (value.history ?? []).slice(-20);
            const message = qualifier?.message_index === -1 || qualifier?.message_index === history.length
              ? {role:"user",text:value.query}
              : Number.isInteger(qualifier?.message_index) && qualifier.message_index >= 0 ? history[qualifier.message_index] : null;
            const copiedQualifier = message?.role === "user" && userSourceText(message.text, qualifier?.text);
            if (message?.role !== "user" || typeof qualifier?.text !== "string" || !qualifier.text.trim()
                || qualifier.text.length > 120 || /[\r\n;]/.test(qualifier.text) || !copiedQualifier
                || /\b(?:not|wrong|incorrect|galat|example|suppose|assume|imagine|guessed)\b/i.test(message.text)) {
              return {status:"retry_arguments",field:"place",reason:"The location qualifier is not exact user-authored evidence. Select the actual village and its explicitly supplied district/state/taluka from their original user messages. Do not substitute another city or repeat known details."};
            }
            copiedFields.location_name += " " + copiedQualifier.trim();
          }
        }
        if (field === "date" && selected.year_source !== undefined) {
          const year = selected.year_source;
          const yearMessage = year?.message_index === -1 || year?.message_index === (value.history ?? []).slice(-20).length
            ? {role:"user",text:value.query}
            : Number.isInteger(year?.message_index) && year.message_index >= 0 ? (value.history ?? []).slice(-20)[year.message_index] : null;
          if (yearMessage?.role !== "user" || !/^\d{4}$/.test(year?.text ?? "") || !new RegExp(`(?<!\\d)${year.text}(?!\\d)`).test(yearMessage.text)
              || /\b(?:not|wrong|incorrect|galat|example|suppose|assume|imagine|guessed)\b/i.test(yearMessage.text)
              || !/^\d{1,2}(?:st|nd|rd|th)?\s*[a-z]+\.?$/i.test(selected.text.trim())) {
            return {status:"retry_arguments",field:"date",reason:"Select the exact day and named month and the explicit four-digit year from user messages for the same person. Never infer a century or copy assistant text. Existing source fields are not missing."};
          }
          try {copiedFields.date = sourceDate(selected.text.trim()+" "+year.text);} catch {
            return {status:"retry_arguments",field:"date",reason:"The selected date parts do not make a valid date. Recheck the user's original day, month and four-digit year; do not invent a value."};
          }
        }
        if (field === "time") {
          if (selected.period_source === undefined && /^(0?[1-9]|1[0-2])(?:[:.]([0-5]\d))?$/.test(selected.text.trim())) {
            const history = (value.history ?? []).slice(-20);
            const periods = [...history, { role: "user", text: value.query }].flatMap((message, index) => {
              const combined = message.role === "user" && splitTimeEvidence({ ...selected, period_source: { message_index: index, text: message.text.trim() } }, history, value.query);
              return combined ? [combined] : [];
            });
            if (new Set(periods).size === 1) {
              // The exact user clock and a unique explicit daypart already
              // establish the value. Do not spend another model/tool round
              // asking it to recopy provenance the application has checked.
              copiedFields.time = periods[0];
              autoTimePeriod = true;
            }
          }
          if (selected.period_source !== undefined) {
            const combined = splitTimeEvidence(selected, value.history ?? [], value.query);
            if (!combined) {
              return { status: "retry_arguments", field: "time", reason: "Select the exact user clock and its separate explicit AM/PM answer for the same person. Do not copy assistant text, mix people, ignore a later clock correction or infer a missing period." };
            }
            copiedFields.time = combined;
          }
          try {
            sourceTime(copiedFields.time);
          } catch {
            // Apply the same explicit daypart normalization used by relative
            // forms, after the exact user-authored substring was verified.
            try {
              copiedFields.time = sourceTime(matchingFormText(selected.text.trim()));
            } catch {
              // Preserve unresolved input so only the time is clarified.
            }
          }
        }
        fields.push(field === "time" && (selected.period_source || autoTimePeriod) ? copiedFields.time
          : field === "date" && selected.year_source ? copiedFields.date
          : field === "place" && selected.qualifier_sources ? copiedFields.location_name : selected.text.trim());
      }
      if (subject === "other") {
        proof = fields.every(Boolean)
          ? matchingFormText(`${fields[0]}\n${fields[1]}\nPlace: ${fields[2]}`)
          : "";
      }
    }
    // This only repairs unusable saved values from source-backed dialogue; the
    // canonical app profile is never changed by the calculation endpoint.
    if (subject === "self" && Object.keys(copiedFields).length) {
      for (const [field, selected] of Object.entries(copiedFields)) {
        let originalValid = false,
          unchanged = false;
        try {
          if (field === "date") {
            originalValid = !!sourceDate(selfBirth.date);
            unchanged = sourceDate(selfBirth.date) === sourceDate(selected);
          } else if (field === "time") {
            originalValid = !!sourceTime(selfBirth.time);
            unchanged = sourceTime(selfBirth.time) === sourceTime(selected);
          } else {
            const { geocode } = await import("./assets/dev-v2/engine.mjs");
            originalValid = !!geocode(selfBirth.location_name);
            unchanged =
              selfBirth.location_name?.trim().toLowerCase() === selected.trim().toLowerCase();
            if (originalValid && !unchanged) {
              const { indiaPlace } = await import("./assets/dev-v2/india-place-lookup.mjs");
              const stored = indiaPlace(selfBirth.location_name);
              const proposed = indiaPlace(selected);
              // Only a matching gazetteer entry establishes an alias. The
              // calculator's broader city fallback is insufficient evidence.
              if (samePlaceReference(stored, proposed)) {
                unchanged = true;
                copiedFields[field] = selfBirth.location_name;
              }
            }
          }
        } catch {
          // A malformed stored field may be repaired from exact user evidence.
        }
        const samePlaceQualified = field === "location_name" && contextualPlace?.text === selected;
        if (originalValid && !unchanged && !samePlaceQualified) {
          return {
            status: "confirmation_required",
            reason:
              "This saved self birth field is valid. Changes require the app's confirmed profile update; do not replace it from a relative's or unconfirmed values.",
          };
        }
      }
    }
    if (subject === "self") {
      Object.assign(selfBirth, copiedFields);
      if (canExportBirth) {
        for (const [field, key] of [["date", "date"], ["time", "time"], ["place", "location_name"]]) {
          const selected = args.birth_fields?.[field];
          if (unavailableFields.has(field)) delete birthFields[key];
          if (!selected || !Object.hasOwn(copiedFields, key)) continue;
          delete birthFields[key];
          if (key === "time" && !selected.period_source && /^(0?[1-9]|1[0-2])(?:[:.]([0-5]\d))?$/.test(selected.text.trim())) continue;
          const sources = [selected, selected.year_source, selected.period_source, ...(selected.qualifier_sources ?? [])].filter(Boolean);
          if (!sources.every(({message_index}) => mayPersistSelfEvidence(birthTurns, message_index === -1 ? birthTurns.length - 1 : message_index))) continue;
          try {
            if (key === "date") birthFields.date = sourceDate(copiedFields.date);
            if (key === "time") birthFields.time = sourceTime(copiedFields.time);
            if (key === "location_name") {
              const { geocode } = await import("./assets/dev-v2/engine.mjs");
              if (geocode(copiedFields.location_name)) birthFields.location_name = copiedFields.location_name;
            }
          } catch {
            // Keep the other independently validated fields when this one is incomplete.
          }
        }
      }
    }
    const birth = subject === "other" ? confirmedFormBirth(proof) : { ...selfBirth };
    if (subject && !birthKey(birth)) {
      // A failed combined form must not erase independently source-verified
      // fields. An ambiguous clock leaves only time unresolved.
      const supplied = birth ?? (subject === "other" ? copiedFields : birth);
      const fields = [];
      try {
        sourceDate(supplied?.date);
      } catch {
        fields.push("date");
      }
      try {
        sourceTime(supplied?.time);
      } catch {
        fields.push("time");
      }
      if (!supplied?.location_name?.trim() || supplied.location_name.toLowerCase() === "unknown") {
        fields.push("place");
      }
      // The drafter can omit a time argument even when the user already
      // said their own birth time is unknown. Keep that user evidence scoped
      // to self and never override a usable clock or another person's chart.
      if (subject === "self" && fields.includes("time") && unknownSelfTime) {
        unavailableFields.add("time");
      }
      const unavailable = fields.filter((field) => unavailableFields.has(field));
      const needed = fields.filter((field) => !unavailableFields.has(field));
      if (unavailable.length && !needed.length) {
        return dateOnlyBirthOutlook(subject, sourceDate(supplied.date), supplied.location_name);
      }
      return {
        status: "needs_birth_details",
        fields: needed,
        ...(unavailable.length ? { unavailable_fields: unavailable } : {}),
        reason:
          "Only these missing or invalid birth fields need clarification: " +
          needed.join(", ") +
          (unavailable.length
            ? ". Already declared unavailable; do not request again: " +
              unavailable.join(", ") +
              ". A general date-only reading can continue after the user supplies the listed fields. Ask directly for those fields. If only place is missing, ask for the birth city or village. Do not promise exact event timing"
            : "") +
          ". First inspect ordered user replies and use birth_fields for each listed field with exact user-written text and source index. If a listed time is explicitly unknown or declined, select that user statement with birth_fields.time.availability unavailable instead of asking for it. Raw birth_date/birth_time/location_name arguments do not fill self fields. Source-checked fields are retained for this turn. Ask only for a genuinely absent or ambiguous field; keep the pending question. Never guess a two-digit year's century or restart the form.",
      };
    }
    const key = JSON.stringify([subject ?? "matching", birth, proof]);
    if (!toolRunners.has(key)) {
      toolRunners.set(
        key,
        makeTools({
          memory,
          birth,
          query: proof,
          history: value.history ?? [],
          gender: value.user_gender,
          profileUpdateStatus: value.profile_update_status,
          semanticBirth: subject === "self" ? birth : undefined,
          semanticSubjectType: subject,
          env,
          signal,
          fetchImpl,
          now: () => asOf,
        }),
      );
    }
    const execute = toolRunners.get(key);
    if (name === "mcp__VedAstro__get_horoscope_predictions") {
      const raw = await execute(name, args);
      const row = typeof raw === "string" ? JSON.parse(raw) : raw;
      const factors = chartFactorEvidence([row]);
      if (!factors) {
        throw Error("Missing calculated chart");
      }
      // A bindu-score label is not an overall career or financial forecast.
      // Retain the calculated values without passing that interpretation to the writer.
      factors.house_strengths = Object.fromEntries(
        Object.entries(factors.house_strengths).map(([house, strength]) => [
          house,
          { sign: strength.sign, bindus: strength.bindus },
        ]),
      );
      // Source instructions belonged to the old multi-stage writer and suppress
      // companion follow-ups. Only calculated data belongs in this tool result.
      const { calculateEventTiming } = await import("./assets/dev-v2/event-timing.mjs");
      const current = calculateEventTiming(row, { topic: "career", horizonMonths: 1, asOf });
      if (current.calculated_active_periods) {
        // An antardasha boundary is not a forecast deadline. Ordinary chart
        // questions need the current lords; exact dates belong to an explicitly
        // requested period schedule or the event-timing tool.
        factors.active_periods = args.include_dasha_schedule === true
          ? current.calculated_active_periods
          : Object.fromEntries(Object.entries(current.calculated_active_periods)
            .map(([level, period]) => [level, period ? { lord: period.lord } : null]));
      }
      return {
        subject,
        chart_factors: factors,
        traditional_interpretation: {
          scope: "Rule-based traditional associations, not verified personal abilities, outcomes or event dates. Consider supporting and opposing factors together. factor_balance describes only which lists contain factors; it is not a probability or prediction.",
          areas: (Array.isArray(row.verdict_signals) ? row.verdict_signals : []).map(
            ({ area, positive, negative }) => {
              const supporting = Array.isArray(positive) ? positive : [];
              const opposing = Array.isArray(negative) ? negative : [];
              // Describe the evidence's presence, not a probability or outcome.
              const factor_balance = supporting.length
                ? (opposing.length ? "both_present" : "supporting_only")
                : (opposing.length ? "opposing_only" : "no_factors");
              return { area, supporting, opposing, factor_balance };
            },
          ),
        },
        ashtakavarga: row.ashtakavarga,
        sade_sati: row.sade_sati,
        period_scope: args.include_dasha_schedule === true
          ? "Period schedule only, not event timing"
          : "Current period lords only. Event windows require calculate_event_timing; do not invent a forecast or caution deadline.",
        ...(args.include_dasha_schedule === true
          ? { dasha_schedule: row.dasha, schedule_scope: "Period schedule only, not event timing" }
          : {}),
      };
    }
    if (name !== "calculate_event_timing") {
      return execute(name, args);
    }
    const raw = await execute("mcp__VedAstro__get_horoscope_predictions", { subject });
    let row = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (row.content) {
      row = JSON.parse(row.content.find((c) => c.type === "text")?.text ?? "{}");
    }
    const { calculateEventTiming } = await import("./assets/dev-v2/event-timing.mjs");
    const timing = calculateEventTiming(row, {
      topic: args.topic,
      propertyEvent: args.event,
      vehicleEvent: args.event,
      asOf,
    });
    const eventTiming = projectedTiming({ event_timing: timing }, args.topic) ?? {
      status: timing.status,
      limits: timing.limits,
    };
    // A search boundary is not an event date or a waiting period. When there
    // is no selected window, avoid handing the writer an unrelated end date.
    if (!eventTiming.selected) {
      delete eventTiming.horizon;
      eventTiming.interpretation =
        "No qualifying event window was calculated. This is not a negative forecast or a waiting deadline. Reply in two short sentences: acknowledge the timing once, for example 'Filhaal iske samay ka saaf sanket nahi dikh raha.' Then briefly explain one relevant available current-period factor, if supported, or give a practical next step. Do not force a negative or positive verdict solely from an empty window. A brief relevant closing question is welcome when the user wants to continue; respect the normal contextual closing exceptions. Omit any explanation of your refusal to guess or invent a date, calculation verification or certainty disclaimers. An empty result establishes no adverse period and does not mean the event cannot happen.";
    }
    return {
      event_timing: eventTiming,
      subject,
      calculation_scope: args.topic,
      requested_event: args.topic === "relationship" ? "general_relationship_opportunities" : args.event,
      interpretation:
        "These are astrological estimates for the calculated topic. Express uncertainty naturally in the outlook, without a separate stock disclaimer. No qualifying window does not mean the event cannot happen." +
        (args.topic === "relationship"
          ? " These dates describe general relationship opportunities for the selected person. Label that scope in the opening sentence, not a named person's return, reply, unblocking or renewed contact date. Do not write 'dobara baat hone ke liye' before this window. Address the particular person's communication through the known conversation and mutual choices, without making the user wait for this general window or adding a 'pakki tareekh' / guarantee disclaimer."
          : ""),
    };
  };
  try {
    const result = await openCalculationFlow(value, {
      getModelCalls: () => transportCalls,
      selectMemory: Boolean(prepared),
      savedContext,
      memoryUpdateStatus,
      // An absent setting must not silently restore the extra model judge.
      reviewEnabled: env.ASTROFRIEND_OPEN_CALCULATION_REVIEW_ENABLED === "1",
      signal,
      now,
      redact,
      execute: run,
      generate: withFlashPilot(value, env, signal, unknownSelfTime, async (
        { review, ...body }, override, requestSignal = signal,
      ) => {
        const selected = override || (review ? env.ASTROFRIEND_REVIEW_MODEL || model : model);
        const response = await requestModel("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          signal: requestSignal,
          headers: {
            Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...body,
            model: selected,
            ...(override ? { reasoning: { enabled: false }, temperature: 0.2 } : {}),
            // Luna counts reasoning against max_tokens. The old 700-token
            // review cap could produce only reasoning and no JSON verdict.
            max_tokens:
              selected === "openai/gpt-6-luna" ? (review ? 1600 : 2400) : review ? 700 : 1300,
            ...(selected === "openai/gpt-6-luna" ? { reasoning: { effort: "low" } } : {}),
            ...(selected === "qwen/qwen3-next-80b-a3b-instruct" ? { temperature: 0 } : {}),
            provider: {
              require_parameters: true,
              max_price: {
                prompt: 0.5,
                completion: selected === "qwen/qwen3-next-80b-a3b-instruct" ? 1.1 : 0.5,
              },
            },
          }),
        });
        if (!response.ok) {
          await response.body?.cancel();
          throw Object.assign(Error("Open calculation model unavailable"), {
            code: `model_http_${response.status}`,
          });
        }
        const data = await response.json();
        usage.push({
          generation_id: data.id,
          model: data.model ?? selected,
          provider: data.provider,
          cost_usd: data.usage?.cost ?? null,
          input_tokens: data.usage?.prompt_tokens,
          output_tokens: data.usage?.completion_tokens,
        });
        if (!response.ok || data.error) {
          throw Error("Open calculation model unavailable");
        }
        const choice = data.choices?.[0] ?? {};
        return prepared && !review ? unpackMemoryChoice(choice) : choice;
      }),
    });
    if (prepared && !signal?.aborted) {
      const { note, reason } = prepared.decide(result.memoryNote, now());
      if (note) {
        // The long-running gateway can finish this bounded write after sending
        // the answer. A slow memory service must not hold a calculation slot.
        void Promise.resolve().then(() => memory.write(note, { automatic: true })).then(
          () => console.info("[wa-memory] add_accepted"),
          () => console.warn("[wa-memory] add_unavailable"),
        );
      } else {
        console.info("[wa-memory] " + reason);
      }
    }
    return {
      schema: "vedastro-direct-reply-v1",
      reply: formatOpenCalculationBubbles(result.reply, result.tools),
      answer_model_calls: result.modelCalls,
      answer_cache_hits: 0,
      answer_reading_tools: result.tools,
      answer_usage: usage,
      answer_validation: [result.reviewed === false ? "open_calculation_source_checked" : "open_calculation_evidence_reviewed"],
      answer_response_flow: "open_calculation",
      ...(Object.keys(birthFields).length ? {answer_self_birth_fields:birthFields} : {}),
      answer_outcome: result.outcome,
    };
  } catch (error) {
    const stage = openCalculationFailureStage(error);
    const reason = stage === "incomplete_memory_envelope" &&
      ["malformed", "missing", "nontext", "blank", "private"].includes(error.memoryReplyReason)
      ? " reply_" + error.memoryReplyReason : "";
    console.warn("[open-calculation] " + stage + reason);
    if (!/^model_http_[45][0-9]{2}$/.test(error.code ?? "")) {
      error.code = "open_calculation_failed";
    }
    error.answer_usage = usage;
    throw error;
  }
}
