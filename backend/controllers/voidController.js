// controllers/voidController.js
const db = require('../config/db'); // adjust path if yours differs

// ── POST /api/void/verify ─────────────────────────────────────────
// Called by POS.js to check manager card or PIN before voiding
const verifyManager = async (req, res) => {
  const { barcode, pin } = req.body;

  if (!barcode && !pin) {
    return res.status(400).json({ message: 'Provide a barcode or PIN' });
  }

  try {
    let manager = null;

    // Try barcode first
    if (barcode) {
      const [rows] = await db.query(
        `SELECT id, name, role, manager_barcode, manager_pin
         FROM users
         WHERE manager_barcode = ? AND is_active = 1 LIMIT 1`,
        [barcode]
      );
      if (rows.length) manager = rows[0];
    }

    // Fall back to PIN
    if (!manager && pin) {
      const [rows] = await db.query(
        `SELECT id, name, role, manager_barcode, manager_pin
         FROM users
         WHERE manager_pin = ? AND role IN ('owner','manager') AND is_active = 1 LIMIT 1`,
        [pin]
      );
      if (rows.length) manager = rows[0];
    }

    if (!manager) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    if (!['owner', 'manager'].includes(manager.role)) {
      return res.status(403).json({ message: 'Insufficient permissions' });
    }

    return res.json({
      authorized:   true,
      manager_id:   manager.id,
      manager_name: manager.name,
    });

  } catch (err) {
    console.error('verifyManager error:', err);
    return res.status(500).json({ message: err.message });
  }
};

// ── POST /api/sales/:id/void ──────────────────────────────────────
// Void an entire sale — restores stock for all items
const voidSale = async (req, res) => {
  const { reason, authorized_by, auth_method } = req.body;
  const saleId = req.params.id;

  if (!reason) return res.status(400).json({ message: 'Void reason is required' });

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Lock & fetch the sale
    const [[sale]] = await conn.query(
      'SELECT * FROM sales WHERE id = ? FOR UPDATE',
      [saleId]
    );
    if (!sale)                    throw new Error('Sale not found');
    if (sale.status === 'voided') throw new Error('Sale is already voided');

    // 2. Restore stock for every item in this sale
    const [items] = await conn.query(
      'SELECT * FROM sale_items WHERE sale_id = ?',
      [sale.id]
    );

    for (const item of items) {
      // Add stock back
      await conn.query(
        'UPDATE products SET stock_quantity = stock_quantity + ? WHERE id = ?',
        [item.quantity, item.product_id]
      );

      // Log stock movement
      await conn.query(
        `INSERT INTO stock_movements (product_id, user_id, type, quantity, reason)
         VALUES (?, ?, 'void_return', ?, ?)`,
        [item.product_id, authorized_by || null, item.quantity,
         `Void — ${reason}`]
      );
    }

    // 3. Mark sale as voided
    await conn.query(
      `UPDATE sales
       SET status = 'voided', voided_by = ?, void_reason = ?, voided_at = NOW()
       WHERE id = ?`,
      [authorized_by || null, reason, sale.id]
    );

    // 4. Write void log
    await conn.query(
      `INSERT INTO void_logs (sale_id, void_type, authorized_by, auth_method, reason)
       VALUES (?, 'sale', ?, ?, ?)`,
      [sale.id, authorized_by || null, auth_method || 'pin', reason]
    );

    await conn.commit();
    return res.json({ message: 'Sale voided successfully', receipt_no: sale.receipt_no });

  } catch (err) {
    await conn.rollback();
    console.error('voidSale error:', err);
    return res.status(400).json({ message: err.message });
  } finally {
    conn.release();
  }
};

// ── POST /api/sales/:id/void-item ─────────────────────────────────
// Void a single item inside a sale
const voidItem = async (req, res) => {
  const { product_id, reason, authorized_by, auth_method } = req.body;
  const saleId = req.params.id;

  if (!product_id) return res.status(400).json({ message: 'product_id is required' });
  if (!reason)     return res.status(400).json({ message: 'Void reason is required' });

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    // Fetch the specific sale item
    const [[item]] = await conn.query(
      'SELECT * FROM sale_items WHERE sale_id = ? AND product_id = ? LIMIT 1',
      [saleId, product_id]
    );
    if (!item) throw new Error('Item not found in this sale');

    // Restore stock
    await conn.query(
      'UPDATE products SET stock_quantity = stock_quantity + ? WHERE id = ?',
      [item.quantity, item.product_id]
    );

    // Recalculate sale total
    await conn.query(
      `UPDATE sales
       SET total_amount = total_amount - ?,
           change_amount = change_amount + ?
       WHERE id = ?`,
      [item.subtotal, item.subtotal, saleId]
    );

    // Remove the item from sale_items
    await conn.query(
      'DELETE FROM sale_items WHERE id = ?',
      [item.id]
    );

    // Stock movement log
    await conn.query(
      `INSERT INTO stock_movements (product_id, user_id, type, quantity, reason)
       VALUES (?, ?, 'void_return', ?, ?)`,
      [item.product_id, authorized_by || null, item.quantity, `Item void — ${reason}`]
    );

    // Void log
    await conn.query(
      `INSERT INTO void_logs (sale_id, void_type, product_id, product_name, authorized_by, auth_method, reason)
       VALUES (?, 'item', ?, ?, ?, ?, ?)`,
      [saleId, item.product_id, item.product_name,
       authorized_by || null, auth_method || 'pin', reason]
    );

    await conn.commit();
    return res.json({ message: `${item.product_name} voided successfully` });

  } catch (err) {
    await conn.rollback();
    console.error('voidItem error:', err);
    return res.status(400).json({ message: err.message });
  } finally {
    conn.release();
  }
};

// ── GET /api/void/logs ────────────────────────────────────────────
// View all void history
const getVoidLogs = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT
         vl.*,
         s.receipt_no,
         u.name AS authorized_by_name
       FROM void_logs vl
       LEFT JOIN sales s ON s.id = vl.sale_id
       LEFT JOIN users u ON u.id = vl.authorized_by
       ORDER BY vl.created_at DESC
       LIMIT 100`
    );
    return res.json(rows);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

module.exports = { verifyManager, voidSale, voidItem, getVoidLogs };