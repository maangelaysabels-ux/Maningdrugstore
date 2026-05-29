const db = require('../config/db');

function genReceipt() {
  const d = new Date();
  return `RCP-${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}-${Math.random().toString(36).substr(2,6).toUpperCase()}`;
}

// POST /api/sales  — process a sale
exports.create = async (req, res) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const { customer_name, items, discount = 0, amount_paid, payment_method = 'cash' } = req.body;

    if (!items || !items.length) return res.status(400).json({ message: 'No items provided' });

    let total = 0;
    const resolvedItems = [];

    for (const item of items) {
      const [rows] = await conn.execute('SELECT * FROM products WHERE id = ? AND is_active = 1 FOR UPDATE', [item.product_id]);
      if (!rows.length) throw new Error(`Product ID ${item.product_id} not found`);
      const p = rows[0];
      if (p.stock_quantity < item.quantity) throw new Error(`Insufficient stock for ${p.name}`);
      const subtotal = p.price * item.quantity;
      total += subtotal;
      resolvedItems.push({ ...p, qty: item.quantity, subtotal });
    }

    const finalTotal = total - parseFloat(discount);
    const change = parseFloat(amount_paid) - finalTotal;
    if (change < 0) throw new Error('Insufficient payment amount');

    const receipt_no = genReceipt();
    const [saleResult] = await conn.execute(
      'INSERT INTO sales (receipt_no,user_id,customer_name,total_amount,discount,amount_paid,change_amount,payment_method) VALUES (?,?,?,?,?,?,?,?)',
      [receipt_no, req.user.id, customer_name || 'Walk-in', finalTotal, discount, amount_paid, change, payment_method]
    );

    for (const item of resolvedItems) {
      await conn.execute(
        'INSERT INTO sale_items (sale_id,product_id,product_name,barcode,quantity,unit_price,subtotal) VALUES (?,?,?,?,?,?,?)',
        [saleResult.insertId, item.id, item.name, item.barcode, item.qty, item.price, item.subtotal]
      );
      await conn.execute('UPDATE products SET stock_quantity = stock_quantity - ? WHERE id = ?', [item.qty, item.id]);
      await conn.execute('INSERT INTO stock_movements (product_id,user_id,type,quantity,reason) VALUES (?,?,?,?,?)',
        [item.id, req.user.id, 'out', item.qty, `Sale ${receipt_no}`]);
    }

    await conn.commit();
    res.status(201).json({ sale_id: saleResult.insertId, receipt_no, total: finalTotal, change, message: 'Sale completed' });
  } catch (err) {
    await conn.rollback();
    res.status(400).json({ message: err.message || 'Sale failed' });
  } finally {
    conn.release();
  }
};

// GET /api/sales
exports.getAll = async (req, res) => {
  try {
    const { page = 1, limit = 20, date_from, date_to } = req.query;
    const offset = (page - 1) * limit;
    let where = ['1=1'];
    let params = [];
    if (date_from) { where.push('DATE(s.created_at) >= ?'); params.push(date_from); }
    if (date_to)   { where.push('DATE(s.created_at) <= ?'); params.push(date_to); }

    const [sales] = await db.execute(`
      SELECT s.*, u.name AS cashier_name,
        (SELECT COUNT(*) FROM sale_items si WHERE si.sale_id = s.id) AS item_count
      FROM sales s
      LEFT JOIN users u ON s.user_id = u.id
      WHERE ${where.join(' AND ')}
      ORDER BY s.created_at DESC
      LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}
    `, params);

    const [[{ total }]] = await db.execute(`SELECT COUNT(*) AS total FROM sales s WHERE ${where.join(' AND ')}`, params);
    res.json({ sales, total, page: parseInt(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/sales/:id  — receipt details
exports.getOne = async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT s.*, u.name AS cashier_name FROM sales s
      LEFT JOIN users u ON s.user_id = u.id WHERE s.id = ?
    `, [req.params.id]);
    if (!rows.length) return res.status(404).json({ message: 'Sale not found' });

    const [items] = await db.execute('SELECT * FROM sale_items WHERE sale_id = ?', [req.params.id]);
    res.json({ ...rows[0], items });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// PATCH /api/sales/:id/void
exports.voidSale = async (req, res) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute('SELECT * FROM sales WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ message: 'Sale not found' });
    if (rows[0].status === 'voided') return res.status(400).json({ message: 'Already voided' });

    const [items] = await conn.execute('SELECT * FROM sale_items WHERE sale_id = ?', [req.params.id]);
    for (const item of items) {
      await conn.execute('UPDATE products SET stock_quantity = stock_quantity + ? WHERE id = ?', [item.quantity, item.product_id]);
    }
    await conn.execute('UPDATE sales SET status = ? WHERE id = ?', ['voided', req.params.id]);
    await conn.commit();
    res.json({ message: 'Sale voided and stock restored' });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ message: 'Server error' });
  } finally {
    conn.release();
  }
};