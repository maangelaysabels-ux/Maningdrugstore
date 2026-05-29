// config/db.js — Secure MySQL connection pool with health check
const mysql = require('mysql2/promise');

const sslConfig = process.env.DB_SSL === 'true'
  ? {
      rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
      ca:  process.env.DB_SSL_CA  || undefined,
      key: process.env.DB_SSL_KEY || undefined,
      cert:process.env.DB_SSL_CERT|| undefined,
    }
  : false;

const pool = mysql.createPool({
  host:               process.env.DB_HOST     || 'localhost',
  port:               parseInt(process.env.DB_PORT) || 3306,
  user:               process.env.DB_USER     || 'root',
  password:           process.env.DB_PASSWORD || '',
  database:           process.env.DB_NAME     || 'maningdrugstore',
  ssl:                sslConfig,
  waitForConnections: true,
  connectionLimit:    parseInt(process.env.DB_POOL_LIMIT) || 15,
  queueLimit:         0,
  connectTimeout:     10000,
  charset:            'utf8mb4',
  timezone:           '+08:00',            // PH time
  multipleStatements: false,               // prevent SQLi via multiple statements
});

// Test connection on startup
pool.getConnection()
  .then(conn => {
    console.log('✅ Database connected successfully');
    conn.release();
  })
  .catch(err => {
    console.error('❌ Database connection failed:', err.message);
    process.exit(1);
  });

// Graceful shutdown
process.on('SIGINT',  () => pool.end().then(() => process.exit(0)));
process.on('SIGTERM', () => pool.end().then(() => process.exit(0)));

module.exports = pool;