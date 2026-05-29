// routes/products.js
const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/productController');
const { authenticate, ownerOnly } = require('../middleware/auth');

router.use(authenticate);

// Lookup endpoints
router.get('/categories',       ctrl.getCategories);
router.get('/suppliers',        ctrl.getSuppliers);
router.get('/archived',         ctrl.getArchived);
router.get('/benchmark',        ctrl.benchmark);
router.get('/barcode/:barcode', ctrl.getByBarcode);
router.get('/search',           ctrl.search);
router.get('/:id/movements',    ctrl.getMovements);
router.get('/:id',              ctrl.getOne);
router.get('/',                 ctrl.getAll);

// Mutating endpoints
router.post('/',                ownerOnly, ctrl.create);
router.put('/:id',              ownerOnly, ctrl.update);
router.patch('/:id/stock',      ctrl.adjustStock);
router.patch('/:id/archive',    ownerOnly, ctrl.archive);
router.patch('/:id/restore',    ownerOnly, ctrl.restore);
router.delete('/:id',           ownerOnly, ctrl.remove);

module.exports = router;