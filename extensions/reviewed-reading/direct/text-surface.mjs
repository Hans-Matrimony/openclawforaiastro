// These authenticated adapters share conversation semantics. Voice retains
// its separate delivery and timing contract.
export function isTextChat(value) {
  return ["whatsapp", "app", "web"].includes(value.reply_surface);
}
