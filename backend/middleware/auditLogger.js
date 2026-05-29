// backend/middleware/auditLogger.js
// Usage: add to any route that needs audit logging
// app.use('/api/products', auditLogger('products'), productRoutes);

const db = require('../config/db');

/**
 * Middleware factory — logs the request to audit_logs after response.
 * @param {string} tableName  - DB table this route operates on
 */
function auditLogger(tableName) {
  return (req, res, next) => {
    // Intercept res.json to capture the response and log after success
    const originalJson = res.json.bind(res);
    res.json = function (body) {
      originalJson(body);

      // Only log mutating methods
      if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return;
      if (res.statusCode >= 400) return; // don't log failed requests

      const actionMap = {
        POST:   'CREATE',
        PUT:    'UPDATE',
        PATCH:  'UPDATE',
        DELETE: 'DELETE',
      };

      const action    = actionMap[req.method] || req.method;
      const userId    = req.user?.id   || null;
      const recordId  = parseInt(req.params?.id) || body?.id || body?.data?.id || null;
      const ipAddress = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || null;
      const details   = JSON.stringify({
        url:    req.originalUrl,
        body:   req.method !== 'GET' ? sanitizeBody(req.body) : undefined,
      }).slice(0, 500); // cap at 500 chars

      db.query(
        `INSERT INTO audit_logs (user_id, action, table_name, record_id, details, ip_address)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [userId, action, tableName, recordId, details, ipAddress]
      ).catch(err => console.error('[AuditLogger]', err.message));
    };
    next();
  };
}

// Remove sensitive fields before logging
function sanitizeBody(body) {
  if (!body || typeof body !== 'object') return body;
  const safe = { ...body };
  ['password', 'password_hash', 'token', 'refreshToken', 'accessToken'].forEach(k => {
    if (k in safe) safe[k] = '[REDACTED]';
  });
  return safe;
}

/**
 * Manual audit log entry — call from route handlers
 * @example  await logAudit(req, 'LOGIN_SUCCESS', 'users', userId, 'Successful login');
 */
async function logAudit(req, action, tableName, recordId, details) {
  const userId    = req.user?.id || null;
  const ipAddress = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || null;
  try {
    await db.query(
      `INSERT INTO audit_logs (user_id, action, table_name, record_id, details, ip_address)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [userId, action, tableName || null, recordId || null, details || null, ipAddress]
    );
  } catch (err) {
    console.error('[logAudit]', err.message);
  }
}

module.exports = { auditLogger, logAudit };