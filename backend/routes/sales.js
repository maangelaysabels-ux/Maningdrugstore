const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/salesController');
const { authenticate, ownerOnly } = require('../middleware/auth');
const { voidSale, voidItem } = require('../controllers/voidController');

router.use(authenticate);
router.post('/',              ctrl.create);
router.get('/',               ctrl.getAll);
router.get('/:id',            ctrl.getOne);
router.patch('/:id/void',     ownerOnly, ctrl.voidSale);
router.post('/:id/void',      voidSale);
router.post('/:id/void-item', voidItem);

module.exports = router;