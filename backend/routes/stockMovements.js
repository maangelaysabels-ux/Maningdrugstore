// backend/routes/stockMovements.js
const express = require('express');
const router  = express.Router();
const db      = require('../utils/db'); // adjust path if your db is elsewhere

// ── GET /api/stock-movements?product_id=&type=&search=&limit=&offset=
// Returns all stock movements, optionally filtered, with product name joined
router.get('/', async (req, res) => {
  try {
    const { product_id, type, search, limit = 100, offset = 0 } = req.query;

    let where = [];
    let params = [];

    if (product_id) {
      where.push('sm.product_id = ?');
      params.push(product_id);
    }
    if (type && type !== 'all') {
      where.push('sm.type = ?');
      params.push(type);
    }
    if (search) {
      where.push('(p.name LIKE ? OR sm.batch_no LIKE ? OR sm.user_name LIKE ?)');
      const s = `%${search}%`;
      params.push(s, s, s);
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [rows] = await db.query(
      `SELECT
         sm.id,
         sm.product_id,
         p.name        AS product_name,
         sm.type,
         sm.quantity,
         sm.batch_no,
         sm.expiry_date,
         sm.received_at,
         sm.user_name,
         sm.notes
       FROM stock_movements sm
       LEFT JOIN products p ON p.id = sm.product_id
       ${whereClause}
       ORDER BY sm.received_at DESC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), parseInt(offset)]
    );

    // Also get total count for pagination
    const [countRows] = await db.query(
      `SELECT COUNT(*) AS total
       FROM stock_movements sm
       LEFT JOIN products p ON p.id = sm.product_id
       ${whereClause}`,
      params
    );

    res.json({ movements: rows, total: countRows[0].total });
  } catch (err) {
    console.error('GET /api/stock-movements error:', err);
    res.status(500).json({ message: 'Failed to fetch stock movements.' });
  }
});

// ── GET /api/stock-movements/summary?product_id=
// Returns per-product current stock levels (sum of inbound - outbound)
router.get('/summary', async (req, res) => {
  try {
    const { product_id } = req.query;
    let where = '';
    let params = [];

    if (product_id) {
      where = 'WHERE sm.product_id = ?';
      params.push(product_id);
    }

    const [rows] = await db.query(
      `SELECT
         p.id,
         p.name,
         p.price,
         COALESCE(SUM(CASE WHEN sm.type = 'inbound'  THEN sm.quantity ELSE 0 END), 0) AS total_in,
         COALESCE(SUM(CASE WHEN sm.type = 'outbound' THEN sm.quantity ELSE 0 END), 0) AS total_out,
         COALESCE(SUM(CASE WHEN sm.type = 'inbound'  THEN sm.quantity
                           WHEN sm.type = 'outbound' THEN -sm.quantity ELSE 0 END), 0) AS current_stock
       FROM products p
       LEFT JOIN stock_movements sm ON sm.product_id = p.id
       ${where ? where.replace('sm.product_id', 'p.id') : ''}
       GROUP BY p.id, p.name, p.price
       ORDER BY p.name ASC`,
      params
    );

    res.json({ summary: rows });
  } catch (err) {
    console.error('GET /api/stock-movements/summary error:', err);
    res.status(500).json({ message: 'Failed to fetch stock summary.' });
  }
});

// ── GET /api/stock-movements/:id  — single movement detail
router.get('/:id', async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT sm.*, p.name AS product_name
       FROM stock_movements sm
       LEFT JOIN products p ON p.id = sm.product_id
       WHERE sm.id = ?`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ message: 'Movement not found.' });
    res.json({ movement: rows[0] });
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch movement.' });
  }
});

// ── POST /api/stock-movements  — record a new inbound/adjustment
router.post('/', async (req, res) => {
  try {
    const { product_id, type, quantity, batch_no, expiry_date, user_name, notes } = req.body;

    if (!product_id || !type || !quantity) {
      return res.status(400).json({ message: 'product_id, type, and quantity are required.' });
    }
    if (!['inbound', 'outbound', 'adjustment'].includes(type)) {
      return res.status(400).json({ message: 'type must be inbound, outbound, or adjustment.' });
    }
    if (quantity <= 0) {
      return res.status(400).json({ message: 'quantity must be greater than 0.' });
    }

    const [result] = await db.query(
      `INSERT INTO stock_movements
         (product_id, type, quantity, batch_no, expiry_date, user_name, notes, received_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
      [product_id, type, quantity, batch_no || null, expiry_date || null, user_name || 'System', notes || null]
    );

    // Fetch the newly created row with product name
    const [newRow] = await db.query(
      `SELECT sm.*, p.name AS product_name
       FROM stock_movements sm
       LEFT JOIN products p ON p.id = sm.product_id
       WHERE sm.id = ?`,
      [result.insertId]
    );

    res.status(201).json({ message: 'Stock movement recorded.', movement: newRow[0] });
  } catch (err) {
    console.error('POST /api/stock-movements error:', err);
    res.status(500).json({ message: 'Failed to record stock movement.' });
  }
});

// ── DELETE /api/stock-movements/:id  — remove a movement (admin only)
router.delete('/:id', async (req, res) => {
  try {
    const [result] = await db.query('DELETE FROM stock_movements WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Movement not found.' });
    res.json({ message: 'Movement deleted.' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete movement.' });
  }
});

module.exports = router;