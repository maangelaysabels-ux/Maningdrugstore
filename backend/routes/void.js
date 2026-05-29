// routes/void.js
const express = require('express');
const router  = express.Router();
const { verifyManager, voidSale, voidItem, getVoidLogs } = require('../controllers/voidController');

// POST /api/void/verify        — check manager card or PIN
router.post('/verify', verifyManager);

// GET  /api/void/logs          — view void history
router.get('/logs', getVoidLogs);

// Note: voidSale and voidItem are mounted under /api/sales
// so they stay in the sales route file (see below)

module.exports = router;