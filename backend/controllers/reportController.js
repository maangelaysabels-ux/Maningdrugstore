// controllers/reportController.js
const db = require('../config/db');

// ── GET /api/reports/dashboard ─────────────────────────────────────

exports.dashboard = async (req, res) => {
  const range = Math.min(90, Math.max(1, parseInt(req.query.range) || 7));
  try {
    // Today's sales
    const [[todayRow]] = await db.execute(`
      SELECT COALESCE(SUM(total_amount),0) AS revenue,
             COUNT(*) AS count
      FROM sales WHERE DATE(created_at) = CURDATE() AND status = 'completed'
    `);

    // Yesterday (for trend)
    const [[yestRow]] = await db.execute(`
      SELECT COALESCE(SUM(total_amount),0) AS revenue
      FROM sales WHERE DATE(created_at) = DATE_SUB(CURDATE(),INTERVAL 1 DAY) AND status='completed'
    `);

    const revenueTrend = yestRow.revenue > 0
      ? ((todayRow.revenue - yestRow.revenue) / yestRow.revenue) * 100
      : null;

    // This month
    const [[monthRow]] = await db.execute(`
      SELECT COALESCE(SUM(total_amount),0) AS revenue,
             COUNT(*) AS count,
             COALESCE(SUM(discount),0) AS discounts
      FROM sales
      WHERE YEAR(created_at) = YEAR(CURDATE())
        AND MONTH(created_at) = MONTH(CURDATE())
        AND status = 'completed'
    `);

    // This year
    const [[yearRow]] = await db.execute(`
      SELECT COALESCE(SUM(total_amount),0) AS revenue,
             COUNT(*) AS count
      FROM sales WHERE YEAR(created_at) = YEAR(CURDATE()) AND status='completed'
    `);

    // Net income (revenue - COGS)
    const [[netRow]] = await db.execute(`
      SELECT
        COALESCE(SUM(s.total_amount),0) AS revenue,
        COALESCE(SUM(si_c.cogs),0)      AS cogs,
        COALESCE(SUM(s.total_amount),0) - COALESCE(SUM(si_c.cogs),0) AS net_income
      FROM sales s
      LEFT JOIN (
        SELECT sale_id, SUM(quantity * cost_price) AS cogs FROM sale_items GROUP BY sale_id
      ) si_c ON si_c.sale_id = s.id
      WHERE MONTH(s.created_at) = MONTH(CURDATE())
        AND YEAR(s.created_at)  = YEAR(CURDATE())
        AND s.status = 'completed'
    `);

    // Product counts
    const [[prodRow]] = await db.execute(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN stock_quantity = 0 THEN 1 ELSE 0 END) AS out_of_stock,
        SUM(CASE WHEN stock_quantity > 0 AND stock_quantity <= low_stock_alert THEN 1 ELSE 0 END) AS low_stock,
        SUM(cost_price * stock_quantity)  AS stock_value,
        SUM(price * stock_quantity)       AS retail_value,
        SUM(CASE WHEN expiry_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(),INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS expiring,
        SUM(CASE WHEN expiry_date < CURDATE() THEN 1 ELSE 0 END) AS expired
      FROM products WHERE is_active = 1 AND is_archived = 0
    `);

    // Sales chart (last N days)
    const [salesChart] = await db.execute(`
      SELECT DATE(created_at) AS date,
             COALESCE(SUM(total_amount),0) AS total,
             COUNT(*) AS transactions
      FROM sales
      WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY) AND status='completed'
      GROUP BY DATE(created_at) ORDER BY date ASC
    `, [range]);

    // Hourly today
    const [hourlyData] = await db.execute(`
      SELECT HOUR(created_at) AS hour,
             COALESCE(SUM(total_amount),0) AS total,
             COUNT(*) AS transactions
      FROM sales WHERE DATE(created_at)=CURDATE() AND status='completed'
      GROUP BY HOUR(created_at) ORDER BY hour ASC
    `);

    // Top products (range)
    const [topProducts] = await db.execute(`
      SELECT p.id, p.name, p.brand_name, p.unit,
             SUM(si.quantity) AS units_sold,
             SUM(si.subtotal) AS revenue,
             SUM(si.quantity * si.cost_price) AS cogs,
             SUM(si.subtotal) - SUM(si.quantity * si.cost_price) AS gross_profit
      FROM sale_items si
      JOIN products p ON p.id = si.product_id
      JOIN sales s    ON s.id = si.sale_id
      WHERE s.created_at >= DATE_SUB(CURDATE(),INTERVAL ? DAY) AND s.status='completed'
      GROUP BY p.id, p.name, p.brand_name, p.unit
      ORDER BY revenue DESC LIMIT 15
    `, [range]);

    // Category breakdown
    const [categoryData] = await db.execute(`
      SELECT COALESCE(c.name,'Uncategorized') AS name,
             SUM(si.quantity * si.unit_price) AS value
      FROM sale_items si
      JOIN products p  ON p.id = si.product_id
      JOIN sales s     ON s.id = si.sale_id
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE s.created_at >= DATE_SUB(CURDATE(),INTERVAL ? DAY) AND s.status='completed'
      GROUP BY c.name ORDER BY value DESC LIMIT 6
    `, [range]);

    // Low stock items
    const [lowStockItems] = await db.execute(`
      SELECT id, name, brand_name, unit, stock_quantity, low_stock_alert
      FROM products
      WHERE stock_quantity <= low_stock_alert AND is_active=1 AND is_archived=0
      ORDER BY (stock_quantity / GREATEST(low_stock_alert,1)) ASC LIMIT 50
    `);

    // Expiring products
    const [expiringItems] = await db.execute(`
      SELECT id, name, brand_name, unit, stock_quantity, expiry_date,
             DATEDIFF(expiry_date,CURDATE()) AS days_left
      FROM products
      WHERE expiry_date <= DATE_ADD(CURDATE(),INTERVAL 30 DAY)
        AND is_active=1 AND is_archived=0
      ORDER BY expiry_date ASC LIMIT 50
    `);

    // Recent sales
    const [recentSales] = await db.execute(`
      SELECT s.id, s.receipt_no, s.customer_name, s.total_amount,
             s.payment_method, s.status, s.created_at,
             u.name AS cashier_name,
             (SELECT COUNT(*) FROM sale_items si WHERE si.sale_id=s.id) AS item_count
      FROM sales s
      LEFT JOIN users u ON u.id = s.user_id
      WHERE s.status='completed'
      ORDER BY s.created_at DESC LIMIT 50
    `);

    // Stock movements last 14 days
    const [stockMovements] = await db.execute(`
      SELECT DATE(created_at) AS date,
             SUM(CASE WHEN type='in'  THEN quantity ELSE 0 END) AS inbound,
             SUM(CASE WHEN type IN ('out','sale') THEN quantity ELSE 0 END) AS outbound
      FROM stock_movements
      WHERE created_at >= DATE_SUB(CURDATE(),INTERVAL 14 DAY)
      GROUP BY DATE(created_at) ORDER BY date ASC
    `);

    // Payment method breakdown
    const [paymentBreakdown] = await db.execute(`
      SELECT payment_method,
             COUNT(*) AS transactions,
             SUM(total_amount) AS revenue
      FROM sales
      WHERE DATE(created_at) >= DATE_SUB(CURDATE(),INTERVAL ? DAY) AND status='completed'
      GROUP BY payment_method
    `, [range]);

    // Audit logs
    let auditLogs = [];
    try {
      [auditLogs] = await db.execute(`
        SELECT al.id, al.action, al.table_name, al.record_id,
               al.details, al.ip_address, al.created_at,
               u.name AS user_name
        FROM audit_logs al
        LEFT JOIN users u ON u.id = al.user_id
        ORDER BY al.created_at DESC LIMIT 200
      `);
    } catch {}

    // Session/Login stats
    let loginStats = { success: 0, failed: 0, locked: 0, active: 0 };
    let securityEvents = [];
    try {
      const [[ls]] = await db.execute(`
        SELECT
          SUM(CASE WHEN success=1 THEN 1 ELSE 0 END) AS success,
          SUM(CASE WHEN success=0 THEN 1 ELSE 0 END) AS failed
        FROM login_attempts WHERE attempted_at >= DATE_SUB(NOW(),INTERVAL 24 HOUR)
      `);
      loginStats.success = Number(ls?.success || 0);
      loginStats.failed  = Number(ls?.failed  || 0);

      const [[lk]] = await db.execute(`
        SELECT COUNT(*) AS locked FROM session_logs
        WHERE event_type='locked' AND created_at >= DATE_SUB(NOW(),INTERVAL 24 HOUR)
      `);
      loginStats.locked = Number(lk?.locked || 0);

      const [[act]] = await db.execute(`
        SELECT COUNT(DISTINCT user_id) AS active FROM refresh_tokens WHERE expires_at > NOW()
      `);
      loginStats.active = Number(act?.active || 0);

      [securityEvents] = await db.execute(`
        SELECT sl.event_type, sl.ip_address, sl.details, sl.created_at,
               u.name AS user_name
        FROM session_logs sl
        LEFT JOIN users u ON u.id = sl.user_id
        WHERE sl.event_type IN ('login_failed','locked')
          AND sl.created_at >= DATE_SUB(NOW(),INTERVAL 7 DAY)
        ORDER BY sl.created_at DESC LIMIT 20
      `);
    } catch {}

    return res.json({
      todaySales:      { revenue: Number(todayRow.revenue),  count: Number(todayRow.count) },
      yesterdaySales:  { revenue: Number(yestRow.revenue) },
      revenueTrend,
      monthSales:      { revenue: Number(monthRow.revenue),  count: Number(monthRow.count), discounts: Number(monthRow.discounts) },
      yearSales:       { revenue: Number(yearRow.revenue),   count: Number(yearRow.count) },
      netIncome:       { revenue: Number(netRow.revenue), cogs: Number(netRow.cogs), net_income: Number(netRow.net_income) },
      totalProducts:   Number(prodRow.total   || 0),
      outOfStock:      Number(prodRow.out_of_stock || 0),
      lowStock:        Number(prodRow.low_stock || 0),
      expiring:        Number(prodRow.expiring || 0),
      expired:         Number(prodRow.expired  || 0),
      stockValue:      Number(prodRow.stock_value  || 0),
      retailValue:     Number(prodRow.retail_value || 0),
      salesChart,
      hourlyData,
      topProducts,
      categoryData,
      paymentBreakdown,
      lowStockItems,
      expiringItems,
      recentSales,
      stockMovements,
      auditLogs,
      loginStats,
      securityEvents,
    });
  } catch (err) {
    console.error('[Dashboard]', err);
    res.status(500).json({ message: err.message });
  }
};

// ── GET /api/reports/sales-summary ────────────────────────────────
// filter: period=daily|weekly|monthly|yearly, date_from, date_to, year, month, week

exports.salesSummary = async (req, res) => {
  try {
    const { period = 'daily', date_from, date_to, year, month, week } = req.query;
    let groupBy, dateExpr, whereExtra = '', params = [];

    // Build date range based on period
    if (period === 'yearly') {
      groupBy  = 'YEAR(s.created_at)';
      dateExpr = 'YEAR(s.created_at)';
    } else if (period === 'monthly') {
      groupBy  = 'YEAR(s.created_at), MONTH(s.created_at)';
      dateExpr = "DATE_FORMAT(s.created_at, '%Y-%m')";
      if (year) { whereExtra += ' AND YEAR(s.created_at)=?'; params.push(year); }
    } else if (period === 'weekly') {
      groupBy  = 'YEARWEEK(s.created_at,1)';
      dateExpr = "CONCAT(YEAR(s.created_at), '-W', LPAD(WEEK(s.created_at,1),2,'0'))";
      if (year) { whereExtra += ' AND YEAR(s.created_at)=?'; params.push(year); }
    } else {
      // daily
      groupBy  = 'DATE(s.created_at)';
      dateExpr = 'DATE(s.created_at)';
    }

    const from = date_from || new Date(new Date().setDate(1)).toISOString().slice(0,10);
    const to   = date_to   || new Date().toISOString().slice(0,10);

    if (period === 'daily') {
      whereExtra += ' AND DATE(s.created_at) BETWEEN ? AND ?';
      params.push(from, to);
    }

    const [byPeriod] = await db.execute(`
      SELECT
        ${dateExpr} AS period_label,
        COUNT(*) AS transactions,
        SUM(s.total_amount) AS revenue,
        SUM(s.discount) AS discounts,
        AVG(s.total_amount) AS avg_sale,
        SUM(si_c.cogs) AS cogs,
        SUM(s.total_amount) - COALESCE(SUM(si_c.cogs),0) AS net_income
      FROM sales s
      LEFT JOIN (
        SELECT sale_id, SUM(quantity * cost_price) AS cogs FROM sale_items GROUP BY sale_id
      ) si_c ON si_c.sale_id = s.id
      WHERE s.status='completed' ${whereExtra}
      GROUP BY ${groupBy}
      ORDER BY ${groupBy} DESC
    `, params);

    const [[summary]] = await db.execute(`
      SELECT
        COUNT(*) AS total_transactions,
        COALESCE(SUM(s.total_amount),0)  AS total_revenue,
        COALESCE(SUM(s.discount),0)      AS total_discount,
        COALESCE(AVG(s.total_amount),0)  AS avg_sale,
        COALESCE(SUM(si_c.cogs),0)       AS total_cogs,
        COALESCE(SUM(s.total_amount),0) - COALESCE(SUM(si_c.cogs),0) AS total_net_income
      FROM sales s
      LEFT JOIN (
        SELECT sale_id, SUM(quantity * cost_price) AS cogs FROM sale_items GROUP BY sale_id
      ) si_c ON si_c.sale_id = s.id
      WHERE s.status='completed' ${whereExtra}
    `, params);

    const [topProducts] = await db.execute(`
      SELECT si.product_name,
             SUM(si.quantity) AS units_sold,
             SUM(si.subtotal) AS revenue,
             SUM(si.quantity * si.cost_price) AS cogs
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id
      WHERE s.status='completed' ${whereExtra}
      GROUP BY si.product_name ORDER BY units_sold DESC LIMIT 10
    `, params);

    res.json({ summary, byPeriod, topProducts, period, date_from: from, date_to: to });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// ── GET /api/reports/inventory ────────────────────────────────────

exports.inventoryReport = async (req, res) => {
  try {
    const [products] = await db.execute(`
      SELECT p.id, p.barcode, p.name, p.brand_name,
             c.name AS category, s.name AS supplier,
             p.dosage, p.unit, p.price, p.cost_price,
             p.stock_quantity, p.low_stock_alert, p.expiry_date,
             (p.price - p.cost_price) AS margin,
             ROUND((p.price - p.cost_price)/NULLIF(p.price,0)*100,2) AS margin_pct,
             (p.stock_quantity * p.cost_price) AS stock_value,
             (p.stock_quantity * p.price) AS retail_value,
             CASE
               WHEN p.stock_quantity = 0 THEN 'Out of Stock'
               WHEN p.stock_quantity <= p.low_stock_alert THEN 'Low Stock'
               ELSE 'In Stock'
             END AS stock_status,
             CASE
               WHEN p.expiry_date < CURDATE() THEN 'Expired'
               WHEN p.expiry_date <= DATE_ADD(CURDATE(),INTERVAL 30 DAY) THEN 'Expiring Soon'
               ELSE 'OK'
             END AS expiry_status
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN suppliers  s ON s.id = p.supplier_id
      WHERE p.is_active=1 AND p.is_archived=0
      ORDER BY p.name ASC
    `);
    res.json({ products });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// ── GET /api/reports/audit ────────────────────────────────────────

exports.auditReport = async (req, res) => {
  try {
    const { page = 1, limit = 50, action, table_name, user_id, date_from, date_to } = req.query;
    const offset = (page - 1) * limit;
    let where = ['1=1'], params = [];

    if (action)     { where.push('al.action LIKE ?');     params.push(`%${action}%`); }
    if (table_name) { where.push('al.table_name = ?');    params.push(table_name); }
    if (user_id)    { where.push('al.user_id = ?');       params.push(user_id); }
    if (date_from)  { where.push('DATE(al.created_at) >= ?'); params.push(date_from); }
    if (date_to)    { where.push('DATE(al.created_at) <= ?'); params.push(date_to); }

    const [logs] = await db.execute(`
      SELECT al.*, u.name AS user_name
      FROM audit_logs al
      LEFT JOIN users u ON u.id = al.user_id
      WHERE ${where.join(' AND ')}
      ORDER BY al.created_at DESC
      LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}
    `, params);

    const [[{ total }]] = await db.execute(
      `SELECT COUNT(*) AS total FROM audit_logs al WHERE ${where.join(' AND ')}`, params
    );
    res.json({ logs, total, page: parseInt(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};