import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const COOKIE = 'nap_session';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const clean = (v) => (typeof v === 'string' ? v.trim() : '');
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
const isPlanner = (d) => d && typeof d === 'object' && !Array.isArray(d) && d.days && typeof d.days === 'object';

export const createApp = ({ db, secret, production = false }) => {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        upgradeInsecureRequests: production ? [] : null,
      },
    },
  }));
  app.use(express.json({ limit: '1mb' }), cookieParser());

  const cookieOpts = { httpOnly: true, sameSite: 'strict', secure: production, path: '/' };
  const signIn = (res, user) => {
    res.cookie(COOKIE, jwt.sign({ uid: String(user.id) }, secret, { expiresIn: '7d' }), { ...cookieOpts, maxAge: WEEK_MS });
    res.json({ user: { id: String(user.id), name: user.name, email: user.email } });
  };
  const auth = (req, res, next) => {
    try { req.uid = jwt.verify(req.cookies[COOKIE], secret).uid; next(); }
    catch { res.status(401).json({ error: 'Please log in.' }); }
  };
  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again in 15 minutes.' } });

  app.post('/api/register', limiter, wrap(async (req, res) => {
    const email = clean(req.body?.email).toLowerCase(), name = clean(req.body?.name), password = req.body?.password;
    if (!name || name.length > 40) return res.status(400).json({ error: 'Enter a name (up to 40 characters).' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return res.status(400).json({ error: 'Enter a valid email.' });
    if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) return res.status(400).json({ error: 'Password must be 8 to 72 characters.' });
    const { rows } = await db.query(
      'INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id, name, email',
      [email, name, await bcrypt.hash(password, 12)]);
    rows[0] ? signIn(res, rows[0]) : res.status(409).json({ error: 'That email already has an account.' });
  }));

  app.post('/api/login', limiter, wrap(async (req, res) => {
    const { rows } = await db.query('SELECT * FROM users WHERE email = $1', [clean(req.body?.email).toLowerCase()]);
    const ok = rows[0] && await bcrypt.compare(String(req.body?.password ?? ''), rows[0].password_hash);
    ok ? signIn(res, rows[0]) : res.status(401).json({ error: 'Wrong email or password.' });
  }));

  app.post('/api/logout', (req, res) => res.clearCookie(COOKIE, cookieOpts).json({ ok: true }));

  app.get('/api/me', auth, wrap(async (req, res) => {
    const { rows } = await db.query('SELECT id, name, email FROM users WHERE id = $1', [req.uid]);
    rows[0] ? res.json({ user: rows[0] }) : res.status(401).json({ error: 'Please log in.' });
  }));

  app.get('/api/planner', auth, wrap(async (req, res) => {
    const { rows } = await db.query('SELECT data, version FROM planners WHERE user_id = $1', [req.uid]);
    res.json(rows[0] ?? { data: null, version: 0 });
  }));

  // Optimistic locking: a save only lands if it was based on the latest version.
  app.put('/api/planner', auth, wrap(async (req, res) => {
    const { data, version, userId } = req.body ?? {};
    if (userId !== String(req.uid)) return res.status(401).json({ error: 'You are signed in to a different account.' });
    if (!isPlanner(data) || !Number.isInteger(version)) return res.status(400).json({ error: 'Invalid planner data.' });
    const { rows } = version === 0
      ? await db.query('INSERT INTO planners (user_id, data) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING version', [req.uid, data])
      : await db.query('UPDATE planners SET data = $2, version = version + 1, updated_at = now() WHERE user_id = $1 AND version = $3 RETURNING version', [req.uid, data, version]);
    rows[0] ? res.json(rows[0]) : res.status(409).json({ error: 'This planner changed on another device.' });
  }));

  app.get('/healthz', (req, res) => res.send('ok'));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

  // Link previews need absolute URLs, so fill them in from APP_URL (or Render's own variable).
  const base = (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
  const page = readFileSync(`${PUBLIC}index.html`, 'utf8').replaceAll('%APP_URL%', base);
  app.get(['/', '/index.html'], (req, res) => res.type('html').send(page));
  app.use(express.static(PUBLIC));

  app.use((err, req, res, next) => {
    if (err.status && err.status < 500) return res.status(err.status).json({ error: 'Bad request.' });
    console.error(err);
    res.status(500).json({ error: 'Server error. Try again.' });
  });
  return app;
};
