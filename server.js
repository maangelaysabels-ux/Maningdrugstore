require('dotenv').config();
const express   = require('express');
const cors      = require('cors');
const rateLimit = require('express-rate-limit');

const app = express();

// ── Middleware ────────────────────────────────────────────────────
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:3000', credentials: true }));
app.use(express.json());

// Rate limiter for auth routes (20 attempts per 15 min)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { message: 'Too many requests, please try again later.' }
});

// ── Routes ────────────────────────────────────────────────────────
const authRoutes    = require('./backend/routes/auth');
const productRoutes = require('./backend/routes/products');
const salesRoutes   = require('./backend/routes/sales');
const { reportsRouter, usersRouter } = require('./backend/routes/index');

app.use('/api/auth',     authLimiter, authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/sales',    salesRoutes);
app.use('/api/reports',  reportsRouter);
app.use('/api/users',    usersRouter);

// Health check
app.get('/api/health', (req, res) => res.json({ status: 'ok', system: 'ManingDrugStore' }));

// 404 handler
app.use((req, res) => res.status(404).json({ message: 'Route not found' }));

// ── Start Server ──────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`✅ ManingDrugStore backend running on http://localhost:${PORT}`);
});