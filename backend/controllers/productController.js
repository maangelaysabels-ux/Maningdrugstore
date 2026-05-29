// controllers/productController.js
const db = require('../config/db');

async function logAudit(userId, action, recordId, details, oldVals = null, newVals = null, ip = null) {
  try {
    await db.execute(
      `INSERT INTO audit_logs (user_id, action, table_name, record_id, old_values, new_values, details, ip_address)
       VALUES (?,?,?,?,?,?,?,?)`,
      [userId||null, action, 'products', recordId||null,
       oldVals ? JSON.stringify(oldVals) : null,
       newVals ? JSON.stringify(newVals) : null,
       details||null, ip||null]
    );
  } catch {}
}

// GET /api/products
exports.getAll = async (req, res) => {
  try {
    const { search='', low_stock='', expiry_status='', category_id='', page=1, limit=20 } = req.query;
    const offset = (page-1)*limit;
    let where = ['p.is_active=1', 'p.is_archived=0'], params = [];

    if (search) {
      where.push('(p.name LIKE ? OR p.brand_name LIKE ? OR p.barcode LIKE ? OR p.dosage LIKE ?)');
      params.push(`%${search}%`,`%${search}%`,`%${search}%`,`%${search}%`);
    }
    if (low_stock === '1') where.push('p.stock_quantity <= p.low_stock_alert');
    if (category_id)       { where.push('p.category_id = ?'); params.push(category_id); }
    if (expiry_status === 'expiring')  where.push('p.expiry_date <= DATE_ADD(CURDATE(),INTERVAL 30 DAY) AND p.expiry_date >= CURDATE()');
    if (expiry_status === 'expired')   where.push('p.expiry_date < CURDATE()');

    const whereStr = 'WHERE ' + where.join(' AND ');

    const [products] = await db.execute(`
      SELECT p.*,
             c.name AS category_name,
             s.name AS supplier_name,
             GREATEST(0, COALESCE((
               SELECT SUM(CASE WHEN sm.type='in' THEN sm.quantity
                               WHEN sm.type IN ('out','sale') THEN -sm.quantity
                               ELSE 0 END)
               FROM stock_movements sm
               WHERE sm.product_id = p.id
                 AND (sm.expiry_date IS NULL OR sm.expiry_date >= CURDATE())
             ), p.stock_quantity)) AS stock_quantity,
             COALESCE((
               SELECT SUM(CASE WHEN sm.type='in' THEN sm.quantity
                               WHEN sm.type IN ('out','sale') THEN -sm.quantity
                               ELSE 0 END)
               FROM stock_movements sm
               WHERE sm.product_id = p.id
                 AND sm.expiry_date IS NOT NULL AND sm.expiry_date < CURDATE()
             ), 0) AS expired_quantity,
             CASE
               WHEN GREATEST(0, COALESCE((
                 SELECT SUM(CASE WHEN sm.type='in' THEN sm.quantity
                                 WHEN sm.type IN ('out','sale') THEN -sm.quantity
                                 ELSE 0 END)
                 FROM stock_movements sm
                 WHERE sm.product_id = p.id
                   AND (sm.expiry_date IS NULL OR sm.expiry_date >= CURDATE())
               ), p.stock_quantity)) = 0 THEN 'Out of Stock'
               WHEN GREATEST(0, COALESCE((
                 SELECT SUM(CASE WHEN sm.type='in' THEN sm.quantity
                                 WHEN sm.type IN ('out','sale') THEN -sm.quantity
                                 ELSE 0 END)
                 FROM stock_movements sm
                 WHERE sm.product_id = p.id
                   AND (sm.expiry_date IS NULL OR sm.expiry_date >= CURDATE())
               ), p.stock_quantity)) <= p.low_stock_alert THEN 'Low Stock'
               ELSE 'In Stock'
             END AS stock_status,
             CASE
               WHEN p.expiry_date < CURDATE() THEN 'Expired'
               WHEN p.expiry_date <= DATE_ADD(CURDATE(),INTERVAL 30 DAY) THEN 'Expiring Soon'
               ELSE 'OK'
             END AS expiry_status
      FROM products p
      LEFT JOIN categories c ON c.id=p.category_id
      LEFT JOIN suppliers  s ON s.id=p.supplier_id
      ${whereStr}
      ORDER BY p.name ASC
      LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}
    `, params);

    // Sync stock_quantity in products table — non-expired batches only
    products.forEach(p => {
      const movQty = Math.max(0, parseInt(p.stock_quantity) || 0);
      db.execute(
        'UPDATE products SET stock_quantity=? WHERE id=? AND stock_quantity!=?',
        [movQty, p.id, movQty]
      ).catch(() => {});
    });

    const [[{total}]] = await db.execute(
      `SELECT COUNT(*) AS total FROM products p ${whereStr}`, params
    );

    res.json({ products, total, page: parseInt(page), pages: Math.ceil(total/limit) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/products/search — POS live search
exports.search = async (req, res) => {
  try {
    const { q='' } = req.query;
    if (!q.trim()) return res.json([]);
    const like   = `%${q.trim()}%`;
    const prefix = `${q.trim()}%`;
    const [rows] = await db.execute(`
      SELECT id, barcode, name, brand_name, dosage, unit, price, cost_price,
             stock_quantity, low_stock_alert, expiry_date
      FROM products
      WHERE is_active=1 AND is_archived=0
        AND (name LIKE ? OR barcode LIKE ? OR brand_name LIKE ?)
      ORDER BY
        CASE WHEN name LIKE ? THEN 0 WHEN barcode LIKE ? THEN 1 ELSE 2 END, name ASC
      LIMIT 10
    `, [like, like, like, prefix, prefix]);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/products/barcode/:barcode
exports.getByBarcode = async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT id,barcode,name,brand_name,dosage,unit,price,cost_price,
              stock_quantity,low_stock_alert,expiry_date,is_active
       FROM products WHERE barcode=? AND is_active=1 AND is_archived=0`,
      [req.params.barcode]
    );
    if (!rows.length) return res.status(404).json({ message: 'Product not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/products/archived
exports.getArchived = async (req, res) => {
  try {
    const { search='', page=1, limit=20 } = req.query;
    const offset = (page-1)*limit;
    let where = ['p.is_archived=1'], params = [];
    if (search) {
      where.push('(p.name LIKE ? OR p.brand_name LIKE ?)');
      params.push(`%${search}%`,`%${search}%`);
    }
    const whereStr = 'WHERE ' + where.join(' AND ');
    const [products] = await db.execute(`
      SELECT p.*, u.name AS archived_by_name
      FROM products p
      LEFT JOIN users u ON u.id = p.archived_by
      ${whereStr}
      ORDER BY p.archived_at DESC
      LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}
    `, params);
    const [[{total}]] = await db.execute(
      `SELECT COUNT(*) AS total FROM products p ${whereStr}`, params
    );
    res.json({ products, total, page: parseInt(page), pages: Math.ceil(total/limit) });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/products/:id
exports.getOne = async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT p.*, c.name AS category_name, s.name AS supplier_name
      FROM products p
      LEFT JOIN categories c ON c.id=p.category_id
      LEFT JOIN suppliers  s ON s.id=p.supplier_id
      WHERE p.id=?
    `, [req.params.id]);
    if (!rows.length) return res.status(404).json({ message: 'Product not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// POST /api/products (owner only)
exports.create = async (req, res) => {
  try {
    const {
      barcode, name, brand_name, category_id,
      dosage, unit, price, cost_price, stock_quantity, low_stock_alert, expiry_date, mfg_date, note
    } = req.body;

    // Validation
    if (!barcode || !name || !price)
      return res.status(400).json({ message: 'Barcode, name, and price are required' });
    if (parseFloat(price) < 0)
      return res.status(400).json({ message: 'Price cannot be negative' });
    if (cost_price && parseFloat(cost_price) < 0)
      return res.status(400).json({ message: 'Cost price cannot be negative' });

    const [result] = await db.execute(
      `INSERT INTO products
         (barcode,name,brand_name,category_id,dosage,unit,
          price,cost_price,stock_quantity,low_stock_alert,expiry_date,mfg_date,note)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [barcode, name, brand_name||null, category_id||null,
       dosage||null, unit||'tablet', price, cost_price||0,
       stock_quantity||0, low_stock_alert||10, expiry_date||null, mfg_date||null, note||null]
    );

    if (parseInt(stock_quantity) > 0) {
      await db.execute(
        `INSERT INTO stock_movements
           (product_id,user_id,type,quantity,reason,batch_no,expiry_date,received_at)
         VALUES (?,?,?,?,?,?,?,?)`,
        [result.insertId, req.user.id, 'in', stock_quantity, 'Initial stock',
         'INIT-001', expiry_date||null, new Date().toISOString().slice(0,10)]
      );
    }

    const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress;
    await logAudit(req.user.id, 'CREATE', result.insertId,
      `Product created: ${name} (${barcode})`, null, { name, barcode, price, stock_quantity }, ip);

    res.status(201).json({ id: result.insertId, message: 'Product created successfully' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'Barcode already exists' });
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// PUT /api/products/:id (owner only)
exports.update = async (req, res) => {
  try {
    const {
      barcode, name, brand_name, category_id,
      dosage, unit, price, cost_price, low_stock_alert, expiry_date, mfg_date, note, is_active
    } = req.body;

    // Get old values for audit
    const [oldRows] = await db.execute('SELECT * FROM products WHERE id=?', [req.params.id]);
    if (!oldRows.length) return res.status(404).json({ message: 'Product not found' });

    await db.execute(
      `UPDATE products SET barcode=?,name=?,brand_name=?,category_id=?,
       dosage=?,unit=?,price=?,cost_price=?,low_stock_alert=?,expiry_date=?,mfg_date=?,note=?,
       is_active=?,updated_at=NOW() WHERE id=?`,
      [barcode, name, brand_name||null, category_id||null,
       dosage||null, unit||'tablet', price, cost_price||0,
       low_stock_alert||10, expiry_date||null, mfg_date||null, note||null,
       is_active !== undefined ? is_active : 1, req.params.id]
    );

    const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress;
    await logAudit(req.user.id, 'UPDATE', req.params.id,
      `Product updated: ${name}`, oldRows[0], req.body, ip);

    res.json({ message: 'Product updated successfully' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'Barcode already exists' });
    res.status(500).json({ message: 'Server error' });
  }
};

// PATCH /api/products/:id/stock
exports.adjustStock = async (req, res) => {
  try {
    const { type, quantity, reason, batch_no, expiry_date, mfg_date, received_at, cost_price } = req.body;

    if (!quantity || parseInt(quantity) <= 0)
      return res.status(400).json({ message: 'Quantity must be greater than 0' });
    if (!reason)
      return res.status(400).json({ message: 'Reason is required' });

    const [rows] = await db.execute('SELECT * FROM products WHERE id=?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ message: 'Product not found' });
    const product = rows[0];
    let newQty = product.stock_quantity;

    if (type==='in')              newQty += parseInt(quantity);
    else if (type==='out')        newQty -= parseInt(quantity);
    else if (type==='adjustment') newQty  = parseInt(quantity);
    else return res.status(400).json({ message: 'Invalid type' });

    if (newQty < 0) return res.status(400).json({ message: 'Insufficient stock' });

    await db.execute(
      'UPDATE products SET stock_quantity=?, updated_at=NOW() WHERE id=?',
      [newQty, req.params.id]
    );
    await db.execute(
      `INSERT INTO stock_movements
         (product_id,user_id,type,quantity,reason,batch_no,expiry_date,mfg_date,received_at,cost_price)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [req.params.id, req.user.id, type, quantity, reason,
       batch_no||null, expiry_date||null, mfg_date||null, received_at||null, cost_price||null]
    );

    const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress;
    await logAudit(req.user.id, `STOCK_${type.toUpperCase()}`, req.params.id,
      `Stock ${type}: ${quantity} units — ${reason}`,
      { stock_quantity: product.stock_quantity }, { stock_quantity: newQty }, ip);

    res.json({ message: 'Stock adjusted', new_quantity: newQty });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// PATCH /api/products/:id/archive (owner only)
exports.archive = async (req, res) => {
  try {
    const { reason } = req.body;
    if (!reason) return res.status(400).json({ message: 'Archive reason is required' });

    const [rows] = await db.execute('SELECT * FROM products WHERE id=?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ message: 'Product not found' });

    await db.execute(
      `UPDATE products SET is_active=0, is_archived=1, archived_at=NOW(),
       archived_by=?, archive_reason=? WHERE id=?`,
      [req.user.id, reason, req.params.id]
    );
    await db.execute(
      `INSERT INTO product_archive (product_id, product_data, archived_by, archive_reason)
       VALUES (?, ?, ?, ?)`,
      [req.params.id, JSON.stringify(rows[0]), req.user.id, reason]
    );

    const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress;
    await logAudit(req.user.id, 'ARCHIVE', req.params.id,
      `Product archived: ${rows[0].name} — ${reason}`, rows[0], null, ip);

    res.json({ message: 'Product archived successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// PATCH /api/products/:id/restore (owner only)
exports.restore = async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT * FROM products WHERE id=? AND is_archived=1', [req.params.id]);
    if (!rows.length) return res.status(404).json({ message: 'Archived product not found' });

    await db.execute(
      `UPDATE products SET is_active=1, is_archived=0, archived_at=NULL,
       archived_by=NULL, archive_reason=NULL WHERE id=?`,
      [req.params.id]
    );
    await db.execute(
      `UPDATE product_archive SET restored_at=NOW(), restored_by=?
       WHERE product_id=? AND restored_at IS NULL ORDER BY archived_at DESC LIMIT 1`,
      [req.user.id, req.params.id]
    );

    const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress;
    await logAudit(req.user.id, 'RESTORE', req.params.id,
      `Product restored: ${rows[0].name}`, null, rows[0], ip);

    res.json({ message: 'Product restored successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// DELETE (soft) /api/products/:id — now routes through archive so it appears in Archive panel
exports.remove = async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT * FROM products WHERE id=?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ message: 'Product not found' });

    const reason = 'Deleted by user';

    await db.execute(
      `UPDATE products SET is_active=0, is_archived=1, archived_at=NOW(),
       archived_by=?, archive_reason=?, updated_at=NOW() WHERE id=?`,
      [req.user.id, reason, req.params.id]
    );

    await db.execute(
      `INSERT INTO product_archive (product_id, product_data, archived_by, archive_reason)
       VALUES (?, ?, ?, ?)`,
      [req.params.id, JSON.stringify(rows[0]), req.user.id, reason]
    );

    const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress;
    await logAudit(req.user.id, 'DELETE', req.params.id,
      `Product deleted: ${rows[0].name}`, rows[0], null, ip);

    res.json({ message: 'Product deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/products/:id/movements
exports.getMovements = async (req, res) => {
  try {
    const { page=1, limit=20, type } = req.query;
    const offset = (page-1)*limit;
    let where = ['sm.product_id=?'], params = [req.params.id];
    if (type && type !== 'all') { where.push('sm.type=?'); params.push(type); }

    // Auto-create INIT-001 for legacy products where tracked movements don't match actual stock
    const [prodRows] = await db.execute('SELECT * FROM products WHERE id=?', [req.params.id]);
    if (prodRows.length) {
      const p = prodRows[0];
      const [[{ inboundSum }]] = await db.execute(
        `SELECT COALESCE(SUM(quantity),0) AS inboundSum FROM stock_movements WHERE product_id=? AND type='in'`,
        [req.params.id]
      );
      const [[{ outboundSum }]] = await db.execute(
        `SELECT COALESCE(SUM(quantity),0) AS outboundSum FROM stock_movements WHERE product_id=? AND type IN ('out','sale')`,
        [req.params.id]
      );
      // Ghost stock = actual stock_quantity minus what movements account for
      const trackedBalance = parseInt(inboundSum) - parseInt(outboundSum);
      const ghostQty = parseInt(p.stock_quantity) - trackedBalance;
      if (ghostQty > 0) {
        // Insert INIT-001 to account for the untracked stock
        await db.execute(
          `INSERT INTO stock_movements
             (product_id, user_id, type, quantity, reason, batch_no, expiry_date, mfg_date, received_at)
           VALUES (?, ?, 'in', ?, 'Initial stock (migrated)', 'INIT-001', ?, ?, ?)`,
          [p.id, null, ghostQty, p.expiry_date || null, p.mfg_date || null,
           p.created_at ? p.created_at.toISOString().slice(0,10) : new Date().toISOString().slice(0,10)]
        );
        // Sync stock_quantity to match actual tracked balance after INIT insert
        const newBalance = trackedBalance + ghostQty;
        await db.execute(
          'UPDATE products SET stock_quantity=?, updated_at=NOW() WHERE id=?',
          [newBalance, p.id]
        );
      } else if (ghostQty < 0) {
        // Movements exceed stock_quantity — sync product to match movements (source of truth)
        await db.execute(
          'UPDATE products SET stock_quantity=?, updated_at=NOW() WHERE id=?',
          [trackedBalance, p.id]
        );
      }
    }

    const [rows] = await db.execute(`
      SELECT sm.*, u.name AS user_name
      FROM stock_movements sm
      LEFT JOIN users u ON u.id=sm.user_id
      WHERE ${where.join(' AND ')}
      ORDER BY sm.created_at DESC
      LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}
    `, params);

    const [[{total}]] = await db.execute(
      `SELECT COUNT(*) AS total FROM stock_movements sm WHERE ${where.join(' AND ')}`, params
    );
    res.json({ movements: rows, total, page: parseInt(page), pages: Math.ceil(total/limit) });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/products/categories
exports.getCategories = async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT * FROM categories WHERE is_active=1 ORDER BY name');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/products/suppliers
exports.getSuppliers = async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT * FROM suppliers WHERE is_active=1 ORDER BY name');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/products/benchmark — POS & Inventory benchmark stats
exports.benchmark = async (req, res) => {
  try {
    const [[inv]] = await db.execute(`
      SELECT COUNT(*) AS total_products,
             SUM(stock_quantity) AS total_units,
             SUM(cost_price * stock_quantity) AS total_cost_value,
             SUM(price * stock_quantity) AS total_retail_value,
             AVG(price) AS avg_price,
             SUM(CASE WHEN stock_quantity=0 THEN 1 ELSE 0 END) AS out_of_stock,
             SUM(CASE WHEN stock_quantity>0 AND stock_quantity<=low_stock_alert THEN 1 ELSE 0 END) AS low_stock,
             SUM(CASE WHEN expiry_date < CURDATE() THEN 1 ELSE 0 END) AS expired_count
      FROM products WHERE is_active=1 AND is_archived=0
    `);

    const [[pos]] = await db.execute(`
      SELECT COUNT(*) AS total_sales,
             SUM(total_amount) AS total_revenue,
             AVG(total_amount) AS avg_sale_value,
             MAX(total_amount) AS max_sale,
             SUM((SELECT COUNT(*) FROM sale_items si WHERE si.sale_id=s.id)) AS total_items_sold
      FROM sales s WHERE status='completed'
    `);

    const [[today]] = await db.execute(`
      SELECT COUNT(*) AS sales_today,
             COALESCE(SUM(total_amount),0) AS revenue_today
      FROM sales WHERE DATE(created_at)=CURDATE() AND status='completed'
    `);

    res.json({ inventory: inv, pos, today });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};