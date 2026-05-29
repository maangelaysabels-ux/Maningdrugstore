// controllers/authController.js
const bcrypt = require('bcrypt');
const jwt    = require('jsonwebtoken');
const db     = require('../config/db');

const MAX_ATTEMPTS     = parseInt(process.env.LOGIN_MAX_ATTEMPTS)  || 5;
const WINDOW_MINUTES   = parseInt(process.env.LOGIN_WINDOW_MINUTES) || 1;

// ── helpers ──────────────────────────────────────────────────────

function signTokens(payload) {
  const accessToken  = jwt.sign(payload, process.env.JWT_ACCESS_SECRET,  { expiresIn: process.env.JWT_ACCESS_EXPIRES  || '1m' });
  const refreshToken = jwt.sign(payload, process.env.JWT_REFRESH_SECRET, { expiresIn: process.env.JWT_REFRESH_EXPIRES || '7d' });
  return { accessToken, refreshToken };
}

function getClientInfo(req) {
  return {
    ip:        req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || null,
    userAgent: req.headers['user-agent'] || null,
  };
}

async function logSession(userId, email, eventType, ip, userAgent, details = null) {
  try {
    await db.execute(
      `INSERT INTO session_logs (user_id, email, event_type, ip_address, user_agent, details)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [userId || null, email || null, eventType, ip, userAgent, details]
    );
  } catch (e) { console.error('[SessionLog]', e.message); }
}

async function logAudit(userId, action, tableName, recordId, details, ip = null) {
  try {
    await db.execute(
      `INSERT INTO audit_logs (user_id, action, table_name, record_id, details, ip_address)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [userId || null, action, tableName || null, recordId || null, details || null, ip]
    );
  } catch (e) { console.error('[Audit]', e.message); }
}

async function recordLoginAttempt(email, ip, userAgent, success) {
  try {
    await db.execute(
      `INSERT INTO login_attempts (email, ip_address, user_agent, success)
       VALUES (?, ?, ?, ?)`,
      [email, ip, userAgent, success ? 1 : 0]
    );
  } catch (e) { console.error('[LoginAttempt]', e.message); }
}

async function getRecentFailedAttempts(email, ip) {
  const window = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000);
  const [rows] = await db.execute(
    `SELECT COUNT(*) AS cnt FROM login_attempts
     WHERE (email = ? OR ip_address = ?)
       AND success = 0
       AND attempted_at > ?`,
    [email, ip, window]
  );
  return rows[0].cnt;
}

// ── POST /api/auth/login ──────────────────────────────────────────

exports.login = async (req, res) => {
  const { email, password } = req.body;
  const { ip, userAgent } = getClientInfo(req);

  if (!email || !password)
    return res.status(400).json({ message: 'Email and password are required' });

  try {
    // Brute-force check
    const failedCount = await getRecentFailedAttempts(email, ip);
    if (failedCount >= MAX_ATTEMPTS) {
      await logSession(null, email, 'locked', ip, userAgent,
        `Locked out after ${failedCount} failed attempts`);
      await logAudit(null, 'LOGIN_LOCKED', 'users', null,
        `Account locked: ${email} — ${failedCount} failed attempts from ${ip}`, ip);
      return res.status(429).json({
        message: `Too many failed attempts. Try again in ${WINDOW_MINUTES} minutes.`,
        locked: true,
      });
    }

    const [rows] = await db.execute(
      'SELECT * FROM users WHERE email = ? AND is_active = 1',
      [email]
    );
    const user = rows[0];

    if (!user || !(await bcrypt.compare(password, user.password))) {
      await recordLoginAttempt(email, ip, userAgent, false);
      await logSession(user?.id || null, email, 'login_failed', ip, userAgent, 'Invalid credentials');
      await logAudit(user?.id || null, 'LOGIN_FAILED', 'users', user?.id || null,
        `Failed login attempt for: ${email} from ${ip}`, ip);

      const remaining = MAX_ATTEMPTS - (failedCount + 1);
      return res.status(401).json({
        message: remaining > 0
          ? `Invalid email or password. ${remaining} attempt(s) remaining.`
          : `Account locked. Try again in ${WINDOW_MINUTES} minutes.`,
      });
    }

    const payload = { id: user.id, name: user.name, email: user.email, role: user.role };
    const { accessToken, refreshToken } = signTokens(payload);
    const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await db.execute(
      'INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES (?,?,?)',
      [user.id, refreshToken, expires]
    );
    await db.execute('UPDATE users SET last_login = NOW() WHERE id = ?', [user.id]);
    await recordLoginAttempt(email, ip, userAgent, true);
    await logSession(user.id, email, 'login', ip, userAgent, 'Successful login');
    await logAudit(user.id, 'LOGIN', 'users', user.id,
      `User logged in from ${ip}`, ip);

    res.json({ accessToken, refreshToken, user: payload });
  } catch (err) {
    console.error('[Login]', err);
    res.status(500).json({ message: 'Server error' });
  }
};

// ── POST /api/auth/refresh ────────────────────────────────────────

exports.refresh = async (req, res) => {
  const { refreshToken } = req.body;
  const { ip, userAgent } = getClientInfo(req);
  if (!refreshToken) return res.status(400).json({ message: 'Refresh token required' });
  try {
    const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    const [rows]  = await db.execute(
      'SELECT * FROM refresh_tokens WHERE token = ? AND expires_at > NOW()',
      [refreshToken]
    );
    if (!rows.length) return res.status(401).json({ message: 'Token expired or invalid' });

    await db.execute('DELETE FROM refresh_tokens WHERE token = ?', [refreshToken]);

    const [users] = await db.execute(
      'SELECT id, name, email, role FROM users WHERE id = ? AND is_active = 1',
      [decoded.id]
    );
    if (!users.length) return res.status(401).json({ message: 'User not found' });

    const payload = { id: users[0].id, name: users[0].name, email: users[0].email, role: users[0].role };
    const tokens  = signTokens(payload);
    const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await db.execute(
      'INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES (?,?,?)',
      [users[0].id, tokens.refreshToken, expires]
    );
    await logSession(users[0].id, users[0].email, 'token_refresh', ip, userAgent);
    res.json(tokens);
  } catch {
    res.status(401).json({ message: 'Invalid refresh token' });
  }
};

// ── POST /api/auth/logout ─────────────────────────────────────────

exports.logout = async (req, res) => {
  const { refreshToken } = req.body;
  const { ip, userAgent } = getClientInfo(req);
  if (refreshToken) {
    await db.execute('DELETE FROM refresh_tokens WHERE token = ?', [refreshToken]).catch(() => {});
  }
  if (req.user) {
    await logSession(req.user.id, req.user.email, 'logout', ip, userAgent);
    await logAudit(req.user.id, 'LOGOUT', 'users', req.user.id, `User logged out from ${ip}`, ip);
  }
  res.json({ message: 'Logged out successfully' });
};

// ── GET /api/auth/me ──────────────────────────────────────────────

exports.me = async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT id, name, email, role, phone, address, gender, birth_date,
              profile_picture, is_active, last_login, created_at
       FROM users WHERE id = ? AND is_active = 1`,
      [req.user.id]
    );
    if (!rows.length) return res.status(404).json({ message: 'User not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// ── GET /api/auth/session-logs ────────────────────────────────────

exports.sessionLogs = async (req, res) => {
  try {
    const { page = 1, limit = 50, event_type, user_id } = req.query;
    const offset = (page - 1) * limit;
    let where = ['1=1'], params = [];

    if (event_type) { where.push('sl.event_type = ?'); params.push(event_type); }
    if (user_id)    { where.push('sl.user_id = ?');    params.push(user_id); }

    const [rows] = await db.execute(
      `SELECT sl.*, u.name AS user_name
       FROM session_logs sl
       LEFT JOIN users u ON u.id = sl.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY sl.created_at DESC
       LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}`,
      params
    );
    const [[{ total }]] = await db.execute(
      `SELECT COUNT(*) AS total FROM session_logs sl WHERE ${where.join(' AND ')}`,
      params
    );
    res.json({ logs: rows, total, page: parseInt(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// ── GET /api/auth/login-attempts ─────────────────────────────────

exports.loginAttempts = async (req, res) => {
  try {
    const { page = 1, limit = 50 } = req.query;
    const offset = (page - 1) * limit;
    const [rows] = await db.execute(
      `SELECT * FROM login_attempts ORDER BY attempted_at DESC
       LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}`
    );
    const [[{ total }]] = await db.execute('SELECT COUNT(*) AS total FROM login_attempts');
    res.json({ attempts: rows, total, page: parseInt(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};