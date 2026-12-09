// Combine only an explicitly selected user clock and a separate, closed
// AM/PM answer. Assistant summaries never supply either component.
export function splitTimeEvidence(selected, history, query) {
  const turns = history.slice(-20);
  const source = (part) => {
    const index = part?.message_index === -1 ? turns.length : part?.message_index;
    const message = index === turns.length ? { role: "user", text: query } : turns[index];
    return Number.isInteger(index) &&
      index >= 0 &&
      message?.role === "user" &&
      typeof part?.text === "string" &&
      part.text.trim() &&
      typeof message.text === "string" &&
      message.text.includes(part.text)
      ? { index, text: part.text.trim(), message: message.text }
      : null;
  };
  const clock = source(selected),
    period = source(selected?.period_source);
  if (!clock || !period || clock.index === period.index) {
    return null;
  }
  const hourOnly = /^(0?[1-9]|1[0-2])$/.test(clock.text) && clock.message.trim() === clock.text;
  const parts = /^(0?[1-9]|1[0-2])[:./-]([0-5]\d)$/.exec(hourOnly ? `${clock.text}:00` : clock.text);
  const periodStatement = period.message.trim().replace(/[.!।]+$/u, '').trim().toLowerCase();
  const conversational = /^(?:(?:no|nahi|nahin)[,\s]+)?(dopahar|dophar|afternoon|noon)(?:\s+(?:ka|ki|tha|thi|hai|h)){0,2}$/i.exec(periodStatement);
  const label = conversational ? conversational[1] : period.text.toLowerCase();
  const morning = /^(?:am|morning|subah|सुबह|सकाळी?|সকাল)$/u.test(label);
  const afternoon = /^(?:dopahar|dophar|afternoon|noon|दोपहर|दुपार|দুপুর)$/u.test(label);
  const evening = afternoon || /^(?:pm|evening|shaam|sham|शाम|सायंकाळी?|संध्याकाळी?|সন্ধ্যা)$/u.test(label);
  if (
    !parts ||
    morning === evening ||
    !conversational && period.message
      .trim()
      .replace(/[.!।]+$/u, "")
      .trim() !== period.text
  ) {
    return null;
  }
  if (+parts[1] === 12 && !afternoon && !/^(?:am|pm)$/u.test(label)) {
    return null;
  }
  const sourceClocks = hourOnly ? [[clock.text, clock.text, '00']] : [
    ...clock.message.matchAll(/(?<![\d./-])(\d{1,2})[:./-]([0-5]\d)(?:\s*(am|pm))?(?![\d./-])/giu),
  ];
  if (
    sourceClocks.length !== 1 ||
    /[?？]|\b(?:or|ya|between|approximately|around|maybe)\b|(?:^|\s)(?:या|शायद)(?=\s|$)/iu.test(
      clock.message,
    ) ||
    (sourceClocks[0][3] && sourceClocks[0][3].toLowerCase() !== (morning ? "am" : "pm"))
  ) {
    return null;
  }
  const boundary =
    /\b(?:wife|husband|girlfriend|boyfriend|daughter|son|sister|brother|mother|father|partner|her|his|their|uska|uski|unki|unke|not|wrong|example|suppose|assume|guessed)\b|पत्नी|पति|बेट|बहन|भाई|मुलगा|मुलगी|नवरा|बायको|त्याची|तिची|त्यांचे|तिचे|नाही|नहीं/u;
  const start = Math.min(clock.index, period.index),
    end = Math.max(clock.index, period.index);
  if (
    /\b(?:not|wrong|example|suppose|assume|guessed)\b|नाही|नहीं/u.test(clock.message.toLowerCase())
  ) {
    return null;
  }
  for (const turn of turns.slice(start, end + 1)) {
    if (turn.role === "user" && boundary.test(turn.text.toLowerCase())) {
      return null;
    }
  }
  // A later user clock is a correction, not permission to reuse this pair.
  for (const turn of [...turns.slice(clock.index + 1), { role: "user", text: query }]) {
    if (turn.role !== "user") {
      continue;
    }
    for (const match of turn.text.matchAll(
      /(?<![\d./-])(\d{1,2})[:./-]([0-5]\d)(?:\s*(am|pm))?(?![\d./-])/giu,
    )) {
      if (
        +match[1] !== +parts[1] ||
        match[2] !== parts[2] ||
        (match[3] && match[3].toLowerCase() !== (morning ? "am" : "pm"))
      ) {
        return null;
      }
    }
  }
  for (const turn of [...turns.slice(period.index + 1), { role: "user", text: query }]) {
    if (turn.role !== "user") {
      continue;
    }
    const latest = turn.text
      .trim()
      .toLowerCase()
      .replace(/[.!।]+$/u, "");
    if (
      (morning && /^(?:pm|evening|shaam|sham|dopahar|dophar|afternoon|noon|दोपहर|दुपार|দুপুর|शाम|सायंकाळी?|संध्याकाळी?|সন্ধ্যা)$/u.test(latest)) ||
      (evening && /^(?:am|morning|subah|सुबह|सकाळी?|সকাল)$/u.test(latest))
    ) {
      return null;
    }
  }
  return `${+parts[1]}:${parts[2]} ${morning ? "AM" : "PM"}`;
}
