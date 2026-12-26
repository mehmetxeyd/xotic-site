// Canal Escape leaderboard: one Durable Object holding a small SQLite table.
// Only players who press "Join" in the game are stored. Results are checked
// against a signed start time, so a score can't arrive faster than the game
// could have produced it, and starting several runs at once gains nothing.
// worker/rideboard.js borrows the helpers marked `export`.
//
//   GET  /api/canal/board   top 20 for Endless and for whales saved
//   POST /api/canal/ticket  { mode }               signed start time for a run (nothing stored)
//   POST /api/canal/join    { name? }              -> { key, id, name }
//   POST /api/canal/me      { key }                your entry and ranks
//   POST /api/canal/name    { key, name }          rename
//   POST /api/canal/finish  { key, ticket, score, won }
//   POST /api/canal/leave   { key }                deletes your entry
//   POST /api/canal/admin   { pass, id, action }   'rename' (back to Player ######) or 'remove'.
//                                                   pass is the PARTY_HOST_KEY secret.

import { DurableObject } from 'cloudflare:workers';

const enc = new TextEncoder();
const TOP = 20;                            // names shown per board
const KEEP = 365 * 86400000;               // entries with no run for a year are deleted
const SWEEP = 3600000;                     // up to an hour late, so that several go in one sweep
const CHECK = 30 * 86400000;               // and the board looks for them at least this often
const TICKET_TTL = 6 * 3600000;            // a run must be finished within 6 hours
const ROWS = 60;                           // rows in a story run
const STORY_MIN = 40000;                   // a story run takes at least ~45 s at top speed
const VMAX = 20;                           // faster than the game ever swims (units/s)
const GAP = 9, Z0 = 30;                    // row spacing and first row, as in the game

// The most rows anyone could dodge in `ms` of play
const maxRows = (ms) => Math.max(0, Math.floor(((ms / 1000) * VMAX - Z0) / GAP) + 2);

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}
export const fail = (error, status = 400) => json({ error }, status);

export async function readBody(request, max = 2048) {
  if (Number(request.headers.get('content-length') || 0) > max) return {};
  const t = await request.text().catch(() => '');
  if (t.length > max) return {};
  try { const j = JSON.parse(t); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; } catch (e) { return {}; }
}

export function b64u(bytes) {
  let s = '';
  new Uint8Array(bytes).forEach(b => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function fromB64u(s) {
  const str = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(str, c => c.charCodeAt(0));
}
export async function sha(s) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(String(s)));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// ---- names -----------------------------------------------------------------
// 2–16 letters or numbers in any language, with spaces and . _ ' -
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'-]*$/u;
// Matched anywhere in the name, after lower-casing, stripping accents and undoing 1337-speak
const RUDE_PARTS = ['fuck', 'shit', 'cunt', 'nigg', 'fagg', 'faggot', 'retard', 'whore', 'slut', 'bitch', 'pussy',
  'penis', 'vagina', 'porn', 'rapist', 'nazi', 'hitler', 'kike', 'tranny', 'wichser', 'fotze', 'hurensohn',
  'schlampe', 'schwuchtel', 'kanake', 'ficken', 'nutte', 'missgeburt', 'admin', 'moderator', 'xotic'];
// Matched only as whole words (they hide inside harmless words)
const RUDE_WORDS = new Set(['dick', 'cock', 'rape', 'hure', 'neger', 'arsch', 'spast', 'fick', 'cum', 'ass', 'sex',
  'kkk', 'isis', 'hoe', 'fag', 'spic', 'chink', 'anal', 'nsfw']);
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i' };

function rude(name) {
  const flat = name.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[0134578@$!]/g, c => LEET[c]);
  const squashed = flat.replace(/[^a-z]/g, '');
  if (RUDE_PARTS.some(w => squashed.includes(w))) return true;
  return flat.split(/[^a-z]+/).some(w => RUDE_WORDS.has(w));
}

export function checkName(raw) {
  const name = String(raw ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  const n = Array.from(name).length;
  if (n < 2 || n > 16) return { error: 'Use 2 to 16 letters or numbers.' };
  if (!NAME_RE.test(name)) return { error: "Letters, numbers, spaces and . _ ' - only." };
  if (/^player\s*\d+$/i.test(name)) return { error: 'That name is taken.' };
  if (rude(name)) return { error: 'Please pick a different name.' };
  return { name, lc: name.toLowerCase() };
}

// ---- the board ---------------------------------------------------------------
export class CanalBoard extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.sql = ctx.storage.sql;
    this.hits = new Map();    // ip or player -> { n, t }   short-lived, in memory only
    this.sql.exec(`CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY,          -- public number, also the default name "Player 123456"
      key TEXT NOT NULL UNIQUE,        -- SHA-256 of the secret key kept in the player's browser
      name TEXT NOT NULL,
      name_lc TEXT NOT NULL UNIQUE,
      endless INTEGER NOT NULL DEFAULT 0,
      endless_at INTEGER NOT NULL DEFAULT 0,
      saved INTEGER NOT NULL DEFAULT 0,
      saved_at INTEGER NOT NULL DEFAULT 0,
      last_run INTEGER NOT NULL DEFAULT 0,
      seen INTEGER NOT NULL
    )`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS by_endless ON players (endless DESC, endless_at)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS by_saved ON players (saved DESC, saved_at)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    let secret = this.sql.exec("SELECT v FROM meta WHERE k = 'secret'").toArray()[0]?.v;
    if (!secret) {
      secret = b64u(crypto.getRandomValues(new Uint8Array(32)));
      this.sql.exec("INSERT INTO meta (k, v) VALUES ('secret', ?)", secret);
    }
    this.hmac = crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    // Entries from before there was an alarm get one now
    ctx.blockConcurrencyWhile(async () => {
      try { if (await ctx.storage.getAlarm() === null) await this.tidy(); } catch (e) { /* the next visit tries again */ }
    });
  }

  // Deletes entries with no run for a year. An alarm wakes the board up for this, so it also
  // happens when nobody opens the game any more. With no entries left there is no alarm either.
  async tidy() {
    const now = Date.now();
    this.sql.exec('DELETE FROM players WHERE seen < ?', now - KEEP);
    const oldest = this.sql.exec('SELECT MIN(seen) AS t FROM players').one().t;
    if (oldest !== null) await this.ctx.storage.setAlarm(Math.min(oldest + KEEP + SWEEP, now + CHECK));
  }
  async alarm() {
    await this.tidy();
  }

  // Counts one more for `who`; true once that's over `max` in `win` ms
  over(who, max, win) {
    return this.count(who, win) > max;
  }
  // Request counts per IP address live in memory only, and every few minutes
  // the ones whose window (at most an hour) has passed are dropped.
  count(who, win, add = 1) {
    const now = Date.now();
    if (now - (this.swept || 0) > 300000 || this.hits.size > 20000) {
      for (const [k, a] of this.hits) if (now - a.t > a.win) this.hits.delete(k);
      if (this.hits.size > 20000) this.hits.clear();
      this.swept = now;
    }
    let a = this.hits.get(who);
    if (!a || now - a.t > win) { a = { n: 0, t: now, win }; this.hits.set(who, a); }
    return (a.n += add);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api\/canal/, '');
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    try {
      if (this.over('ip:' + ip, 120, 60000)) return fail('Too many requests. Wait a minute.', 429);
      if (request.method === 'GET' && path === '/board') return this.board();
      if (request.method !== 'POST') return fail('not-found', 404);
      // Only the game on this site may post (blocks other websites from posting in a visitor's name)
      const origin = request.headers.get('Origin');
      if (origin && origin !== url.origin) return fail('Not allowed.', 403);
      const body = await readBody(request);
      switch (path) {
        case '/ticket': return this.ticket(body);
        case '/join': return this.join(body, ip);
        case '/me': return this.me(body);
        case '/name': return this.rename(body);
        case '/finish': return this.finish(body);
        case '/leave': return this.leave(body);
        case '/admin': return this.admin(body, ip);
      }
      return fail('not-found', 404);
    } catch (e) {
      return fail('Something went wrong. Try again.', 500);
    }
  }

  board() {
    const top = (col) => this.sql.exec(
      `SELECT id, name, ${col} AS score FROM players WHERE ${col} > 0 ORDER BY ${col} DESC, ${col}_at ASC LIMIT ${TOP}`).toArray();
    return json({ endless: top('endless'), saved: top('saved') });
  }

  rank(p, col) {
    if (!p[col]) return null;
    const n = this.sql.exec(`SELECT COUNT(*) AS n FROM players WHERE ${col} > ? OR (${col} = ? AND ${col}_at < ?)`,
      p[col], p[col], p[col + '_at']).one().n;
    return n + 1;
  }

  entry(p) {
    return { id: p.id, name: p.name, endless: p.endless, saved: p.saved, rank: { endless: this.rank(p, 'endless'), saved: this.rank(p, 'saved') } };
  }

  async player(key) {
    if (typeof key !== 'string' || key.length < 20 || key.length > 100) return null;
    return this.sql.exec('SELECT * FROM players WHERE key = ?', await sha(key)).toArray()[0] || null;
  }

  // ---- runs: a signed start time, checked when the result comes in ----------
  async ticket(body) {
    const mode = body.mode === 'endless' ? 'e' : 's';
    const data = `${mode}:${Date.now()}:${b64u(crypto.getRandomValues(new Uint8Array(6)))}`;
    const mac = await crypto.subtle.sign('HMAC', await this.hmac, enc.encode(data));
    return json({ ticket: data + '.' + b64u(mac) });
  }

  async readTicket(t) {
    if (typeof t !== 'string' || t.length > 200) return null;
    const [data, mac] = t.split('.');
    if (!data || !mac) return null;
    let ok = false;
    try { ok = await crypto.subtle.verify('HMAC', await this.hmac, fromB64u(mac), enc.encode(data)); } catch (e) { return null; }
    if (!ok) return null;
    const [mode, t0] = data.split(':');
    const start = Number(t0);
    const age = Date.now() - start;
    if (!Number.isFinite(start) || age < 0 || age > TICKET_TTL) return null;
    return { mode: mode === 'e' ? 'endless' : 'story', start, age };
  }

  async finish(body) {
    const p = await this.player(body.key);
    if (!p) return fail('You are not on the leaderboard.', 404);
    const tk = await this.readTicket(body.ticket);
    if (!tk) return fail('That run is too old to count.');
    if (tk.start <= p.last_run) return fail('That run was already counted.', 409);
    const score = Math.floor(Number(body.score));
    if (!Number.isFinite(score) || score < 0 || score > 100000) return fail('That score does not look right.');
    const now = Date.now();
    if (tk.mode === 'endless') {
      if (score > maxRows(tk.age)) return fail('That score came in faster than the game can go.', 422);
      if (score > p.endless) { p.endless = score; p.endless_at = now; }
    } else if (body.won === true) {
      // Runs can't overlap, so there must have been time for a whole run since the last result
      // too. (last_run is 0 until the first one: the run played just before joining counts.)
      const since = p.last_run ? now - p.seen : Infinity;
      if (score !== ROWS || Math.min(tk.age, since) < STORY_MIN) return fail('That run was too quick to count.', 422);
      p.saved += 1; p.saved_at = now;
    }
    this.sql.exec('UPDATE players SET endless = ?, endless_at = ?, saved = ?, saved_at = ?, last_run = ?, seen = ? WHERE id = ?',
      p.endless, p.endless_at, p.saved, p.saved_at, tk.start, now, p.id);
    return json(this.entry(p));
  }

  // ---- players ---------------------------------------------------------------
  async join(body, ip) {
    // only successful joins count towards the limit, so a taken name doesn't use one up
    if (this.count('join:' + ip, 3600000, 0) >= 20) return fail('Too many new players from here. Try again later.', 429);
    let chosen = null;
    if (body.name != null && String(body.name).trim()) {
      chosen = checkName(body.name);
      if (chosen.error) return fail(chosen.error);
      if (this.sql.exec('SELECT 1 FROM players WHERE name_lc = ?', chosen.lc).toArray().length) return fail('That name is taken.');
    }
    let id = 0;
    for (let i = 0; i < 30 && !id; i++) {
      const n = 100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
      if (!this.sql.exec('SELECT 1 FROM players WHERE id = ?', n).toArray().length) id = n;
    }
    if (!id) return fail('The leaderboard is full.', 503);
    const name = chosen ? chosen.name : `Player ${id}`;
    const key = b64u(crypto.getRandomValues(new Uint8Array(24)));
    this.sql.exec('INSERT INTO players (id, key, name, name_lc, seen) VALUES (?, ?, ?, ?, ?)',
      id, await sha(key), name, name.toLowerCase(), Date.now());
    this.count('join:' + ip, 3600000);
    await this.tidy();
    return json({ key, id, name });
  }

  async me(body) {
    const p = await this.player(body.key);
    if (!p) return fail('You are not on the leaderboard.', 404);
    return json(this.entry(p));
  }

  async rename(body) {
    const p = await this.player(body.key);
    if (!p) return fail('You are not on the leaderboard.', 404);
    if (this.over('name:' + p.id, 10, 3600000)) return fail('Too many name changes. Try again later.', 429);
    const raw = String(body.name ?? '').trim();
    const c = raw ? checkName(raw) : { name: `Player ${p.id}`, lc: `player ${p.id}` };
    if (c.error) return fail(c.error);
    if (c.lc !== p.name_lc && this.sql.exec('SELECT 1 FROM players WHERE name_lc = ?', c.lc).toArray().length) return fail('That name is taken.');
    this.sql.exec('UPDATE players SET name = ?, name_lc = ? WHERE id = ?', c.name, c.lc, p.id);
    p.name = c.name;
    return json(this.entry(p));
  }

  async leave(body) {
    const p = await this.player(body.key);
    if (p) this.sql.exec('DELETE FROM players WHERE id = ?', p.id);
    return json({ ok: true });
  }

  // The site owner can reset a rude name or remove an entry.
  async admin(body, ip) {
    if (!this.env.PARTY_HOST_KEY || this.over('admin:' + ip, 5, 600000)) return fail('Not allowed.', 403);
    const a = await sha(String(body.pass || '')), b = await sha(this.env.PARTY_HOST_KEY);
    if (!crypto.subtle.timingSafeEqual(enc.encode(a), enc.encode(b))) return fail('Not allowed.', 403);
    const id = Math.floor(Number(body.id));
    const p = this.sql.exec('SELECT * FROM players WHERE id = ?', id).toArray()[0];
    if (!p) return fail('No player with that number.', 404);
    if (body.action === 'remove') {
      this.sql.exec('DELETE FROM players WHERE id = ?', id);
      return json({ ok: true, removed: id });
    }
    if (body.action === 'rename') {
      this.sql.exec('UPDATE players SET name = ?, name_lc = ? WHERE id = ?', `Player ${id}`, `player ${id}`, id);
      return json({ ok: true, name: `Player ${id}` });
    }
    return fail("action must be 'rename' or 'remove'");
  }
}
