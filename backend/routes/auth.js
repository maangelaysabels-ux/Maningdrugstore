// routes/auth.js
const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/authController');
const { authenticate, ownerOnly } = require('../middleware/auth');

router.post('/login',           ctrl.login);
router.post('/refresh',         ctrl.refresh);
router.post('/logout',          authenticate, ctrl.logout);
router.get('/me',               authenticate, ctrl.me);
router.get('/session-logs',     authenticate, ownerOnly, ctrl.sessionLogs);
router.get('/login-attempts',   authenticate, ownerOnly, ctrl.loginAttempts);

module.exports = router;