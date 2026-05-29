// routes/index.js
const express = require('express');
const { authenticate, ownerOnly } = require('../middleware/auth');

// ── Reports Router ────────────────────────────────────────────────
const reportsRouter = express.Router();
const rCtrl = require('../controllers/reportController');

reportsRouter.use(authenticate);
reportsRouter.get('/dashboard',     rCtrl.dashboard);
reportsRouter.get('/sales-summary', ownerOnly, rCtrl.salesSummary);
reportsRouter.get('/inventory',     rCtrl.inventoryReport);
reportsRouter.get('/audit',         ownerOnly, rCtrl.auditReport);

// ── Users Router ──────────────────────────────────────────────────
const usersRouter = express.Router();
const uCtrl = require('../controllers/userController');
const up = uCtrl.upload.single('profile_picture');

usersRouter.use(authenticate);
usersRouter.get('/',                     ownerOnly, uCtrl.getAll);
usersRouter.get('/:id',                  uCtrl.getOne);
usersRouter.post('/',                    ownerOnly, up, uCtrl.create);
usersRouter.put('/:id',                  up, uCtrl.update);
usersRouter.delete('/:id',               ownerOnly, uCtrl.remove);
usersRouter.post('/:id/change-password', uCtrl.changePassword);

module.exports = { reportsRouter, usersRouter };