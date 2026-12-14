import crypto from 'node:crypto';
import { db, now } from '../db.js';

const scrypt = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');
export const hashPassword = pw => { const salt = crypto.randomBytes(16).toString('hex'); return `${salt}:${scrypt(pw, salt)}`; };
export const verifyPassword = (pw, stored) => {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(scrypt(pw, salt), 'hex'));
};

export const needsSetup = () => db.prepare('SELECT COUNT(*) n FROM users').get().n === 0;

export function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + 30 * 864e5);
  db.prepare('INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,?)').run(token, userId, expires.toISOString());
  res.cookie('sid', token, { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === '1', expires });
}
export function destroySession(req, res) {
  if (req.cookies?.sid) db.prepare('DELETE FROM sessions WHERE token=?').run(req.cookies.sid);
  res.clearCookie('sid');
}
export function currentUser(req) {
  const t = req.cookies?.sid; if (!t) return null;
  const r = db.prepare('SELECT u.id, u.email, u.name, u.role, s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?').get(t);
  if (!r || r.expires_at < now()) return null;
  return r;
}
export function requireAuth(req, res, next) {
  const u = currentUser(req);
  if (!u) return res.status(401).json({ error: needsSetup() ? 'setup' : 'auth' });
  req.user = u; next();
}

// простая защита от перебора пароля
const attempts = new Map();
export function loginThrottle(ip) {
  const a = attempts.get(ip) || { n: 0, until: 0 };
  if (a.until > Date.now()) return Math.ceil((a.until - Date.now()) / 1000);
  return 0;
}
export function loginFailed(ip) {
  const a = attempts.get(ip) || { n: 0, until: 0 };
  a.n++; if (a.n >= 5) { a.until = Date.now() + 60e3 * Math.min(15, a.n - 4); }
  attempts.set(ip, a);
}
export const loginOk = ip => attempts.delete(ip);
