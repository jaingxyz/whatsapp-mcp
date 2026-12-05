// Pure JID resolution and Baileys message-key helpers shared by server.mjs and tests.

// Map a user-supplied target to a WhatsApp jid: a jid passes through, a phone number
// (with country code) becomes <digits>@s.whatsapp.net, otherwise it's an exact chat name
// looked up in the store.
export function resolveJid(to, store) {
  const t = String(to ?? "").trim();
  if (!t) {
    throw new Error("Recipient or chat name cannot be empty.");
  }
  if (t.includes("@")) return t;
  if (/^[0-9 +()-]+$/.test(t)) {
    const digits = t.replace(/[^0-9]/g, "");
    if (digits.length >= 7) return `${digits}@s.whatsapp.net`;
  }
  const jid = store.jidForName(t);
  if (!jid) {
    throw new Error(
      `No chat named "${t}" in the local store. Use a phone number (with country code) or an exact name from list_conversations.`,
    );
  }
  return jid;
}

// Rebuild a Baileys message key from a stored message. The store id is `<jid>:<waId>`;
// strip the chat-jid prefix to recover the raw WhatsApp message id. For incoming group
// messages WhatsApp requires the author jid (participant) or it rejects the delete key.
export function keyFromMessage(msg) {
  const prefix = `${msg.chatJid}:`;
  const waId = msg.id.startsWith(prefix) ? msg.id.slice(prefix.length) : msg.id;
  const key = { remoteJid: msg.chatJid, fromMe: msg.fromMe, id: waId };
  if (msg.participant) key.participant = msg.participant;
  return key;
}
