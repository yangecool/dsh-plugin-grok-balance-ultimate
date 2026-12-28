/** Process-local per-conversation readings. Never substitute them for billed usage. */
import { createHash } from 'node:crypto';

// Grok Build uses UUIDv5 in the OID namespace for the root conversation.
export function conversationGroup(root) {
  const bytes = createHash('sha1').update(Buffer.from('6ba7b8129dad11d180b400c04fd430c8', 'hex'))
    .update('xai:grok-build:conversation-group:' + root).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return bytes.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

export function rootSession(agents, sessionId) {
  const seen = new Set();
  let id = sessionId;
  while (id && !seen.has(id)) {
    seen.add(id);
    const header = agents?.get?.(id)?.session?.header;
    if (header?.origin !== 'subagent' || !header.parentSession) return id;
    id = header.parentSession;
  }
  return sessionId;
}

export function liveTokens(usage) {
  const input = usage?.context_details?.input_tokens;
  const output = usage?.context_details?.output_tokens;
  if (!Number.isSafeInteger(input) || input < 0 || !Number.isSafeInteger(output) || output < 0) return;
  if (Number.isSafeInteger(input + output)) return input + output;
}

export function createContextReadings(readLogin, now = Date.now) {
  const entries = new Map();
  const keyOf = (login, session, model) => {
    if (!login?.userId || !session || !model) return;
    return createHash('sha256').update(JSON.stringify([
      login.userId, login.principalType, login.principalId, session, model,
    ])).digest('hex');
  };
  return {
    bind(options, bearer, model) {
      if (options.purpose !== undefined || !options.sessionId) return;
      const login = readLogin?.();
      if (login?.accessToken !== bearer) return;
      const key = keyOf(login, options.sessionId, model.id);
      if (!key) return;
      const pending = { value: entries.get(key)?.value };
      entries.delete(key);
      entries.set(key, pending);
      if (entries.size > 128) entries.delete(entries.keys().next().value);
      return usage => {
        const tokens = liveTokens(usage);
        if (entries.get(key) !== pending) return;
        pending.value = tokens === undefined ? undefined : { tokens, window: model.contextWindow, at: now() };
      };
    },
    read(session, model) {
      const key = keyOf(readLogin?.(), session, model);
      const value = key && entries.get(key)?.value;
      return value && now() - value.at < 24 * 60 * 60_000 ? value : null;
    },
    clear() { entries.clear(); },
  };
}
