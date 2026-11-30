// Preserve complete wording. A word-count cap must not delete an explanation
// halfway through a claim; split long paragraphs into display bubbles instead.
export function interpretationBubbles(reply, limit = 320) {
  const bubbles = [];
  for (const paragraph of reply.trim().split(/\n\s*\n/u)) {
    let remaining = paragraph.trim();
    while (remaining.length > limit) {
      const candidates = [...remaining.slice(0, limit + 1).matchAll(/[.!?।]\s+|[,;]\s+/gu)];
      const boundary = candidates.at(-1);
      let end = boundary
        ? boundary.index + boundary[0].trimEnd().length
        : remaining.lastIndexOf(" ", limit);
      if (end < 1) {
        // An indivisible URL/code/token remains intact rather than being damaged.
        end = remaining.indexOf(" ", limit);
        if (end < 1) {
          break;
        }
      }
      bubbles.push(remaining.slice(0, end).trim());
      remaining = remaining.slice(end).trim();
    }
    if (remaining) {
      bubbles.push(remaining);
    }
  }
  return bubbles.join("\n\n");
}
