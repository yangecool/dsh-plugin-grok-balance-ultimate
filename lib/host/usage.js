/** Local DSH subscription counters. No prompts, session IDs, credentials or costs. */
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function accountOf(login) {
  if (!login?.userId) return null;
  const scope = [login.userId, login.principalType, login.principalId];
  return createHash('sha256').update(JSON.stringify(scope)).digest('hex');
}

// Use host calendar days so 23/25-hour days also get exactly one bucket.
function dayKey(now, offset = 0) {
  const date = new Date(now);
  date.setDate(date.getDate() + offset);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(value => String(value).padStart(2, '0')).join('-');
}

export function createUsageTracker({ store, logger, now = Date.now }) {
  const path = join(dirname(store.configPath()), 'grok-usage.sqlite');
  let db;
  let closed = false;
  let warned = false;
  function warn() {
    if (!warned) logger?.warn?.('Local Grok token statistics unavailable');
    warned = true;
  }
  function database() {
    if (db) return db;
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    closeSync(openSync(path, 'a', 0o600));
    const connection = new DatabaseSync(path, { timeout: 50 });
    try {
      connection.exec(`CREATE TABLE IF NOT EXISTS daily (
        account TEXT NOT NULL, day TEXT NOT NULL, requests INTEGER NOT NULL,
        input INTEGER NOT NULL, cached INTEGER, output INTEGER NOT NULL,
        PRIMARY KEY(account, day)
      )`);
      db = connection;
      return db;
    } catch (error) {
      connection.close();
      throw error;
    }
  }

  // Bind to the actual account before dispatch. A sign-in change during
  // streaming must never attribute the response to the next user.
  function bindRequest(bearer) {
    try {
      const login = store.readLogin();
      const account = accountOf(login);
      if (!account || login.accessToken !== bearer || closed) return;
      return usage => {
        if (closed) return;
        try {
          // DSH separates cached tokens from fresh input. Reasoning is
          // already part of output. Missing cache data propagates as NULL.
          const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens } = usage;
          const input = inputTokens + (cacheReadTokens ?? 0) + (cacheWriteTokens ?? 0);
          if (![input, outputTokens].every(n => Number.isSafeInteger(n) && n >= 0) || input + outputTokens === 0) return;
          const at = now();
          const sql = database();
          sql.prepare('DELETE FROM daily WHERE day < ?').run(dayKey(at, -13));
          sql.prepare(`INSERT INTO daily VALUES (?, ?, 1, ?, ?, ?)
            ON CONFLICT(account, day) DO UPDATE SET requests=requests+1,
            input=input+excluded.input, cached=cached+excluded.cached, output=output+excluded.output`)
            .run(account, dayKey(at), input, cacheReadTokens ?? null, outputTokens);
        } catch { warn(); }
      };
    } catch { warn(); }
  }

  function read() {
    try {
      const account = accountOf(store.readLogin());
      if (!account || closed) return null;
      const at = now();
      const days = Array.from({ length: 14 }, (_, i) => dayKey(at, i - 13));
      const rows = existsSync(path) ? database().prepare(
        'SELECT day, requests, input, cached, output FROM daily WHERE account=? AND day BETWEEN ? AND ?'
      ).all(account, days[0], days.at(-1)) : [];
      const byDay = new Map(rows.map(row => [row.day, row]));
      return days.map(day => ({ day, ...byDay.get(day) }));
    } catch {
      warn();
      return null;
    }
  }
  return { bindRequest, read, close() { closed = true; db?.close(); db = undefined; } };
}
