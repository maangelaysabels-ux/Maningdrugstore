// backend/routes/reports.js  (dashboard endpoint — replace or merge)
// GET /api/reports/dashboard?range=7

const express = require('express');
const router  = express.Router();
const db      = require('../config/db');

// ─── helper: safe query ─────────────────────────────────────────────────────
async function q(sql, params = []) {
  const [rows] = await db.query(sql, params);
  return rows;
}

// ════════════════════════════════════════════════════════════════════════════
//  GET /api/reports/dashboard
// ════════════════════════════════════════════════════════════════════════════
router.get('/dashboard', async (req, res) => {
  const range = Math.min(90, Math.max(1, parseInt(req.query.range) || 7));

  try {
    // ── 1. Today's sales (aggregate) ─────────────────────────────────────
    const [todayRow] = await q(`
      SELECT
        COALESCE(SUM(total_amount), 0) AS revenue,
        COUNT(*)                       AS count
      FROM sales
      WHERE DATE(created_at) = CURDATE()
        AND is_void = 0
    `);

    // ── 2. Yesterday's sales (for trend %) ───────────────────────────────
    const [yesterdayRow] = await q(`
      SELECT COALESCE(SUM(total_amount), 0) AS revenue
      FROM sales
      WHERE DATE(created_at) = DATE_SUB(CURDATE(), INTERVAL 1 DAY)
        AND is_void = 0
    `);

    const revenueTrend = yesterdayRow.revenue > 0
      ? ((todayRow.revenue - yesterdayRow.revenue) / yesterdayRow.revenue) * 100
      : null;

    // ── 3. This month's sales ────────────────────────────────────────────
    const [monthRow] = await q(`
      SELECT
        COALESCE(SUM(total_amount), 0) AS revenue,
        COUNT(*)                       AS count
      FROM sales
      WHERE YEAR(created_at)  = YEAR(CURDATE())
        AND MONTH(created_at) = MONTH(CURDATE())
        AND is_void = 0
    `);

    // ── 4. Product counts ────────────────────────────────────────────────
    const [productRow] = await q(`
      SELECT
        COUNT(*)                                                      AS total,
        SUM(stock_quantity)                                           AS total_units,
        SUM(CASE WHEN stock_quantity = 0 THEN 1 END)                  AS out_of_stock,
        SUM(CASE WHEN stock_quantity <= low_stock_alert THEN 1 END)   AS low_stock,
        SUM(cost_price  * stock_quantity)                             AS stock_value,
        SUM(price       * stock_quantity)                             AS retail_value,
        SUM(CASE WHEN expiry_date BETWEEN CURDATE()
                 AND DATE_ADD(CURDATE(), INTERVAL 30 DAY) THEN 1 END) AS expiring
      FROM products
      WHERE is_active = 1 AND is_archived = 0
    `);

    // ── 5. Sales chart — last N days ─────────────────────────────────────
    const salesChart = await q(`
      SELECT
        DATE(created_at)               AS date,
        COALESCE(SUM(total_amount), 0) AS total
      FROM sales
      WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
        AND is_void = 0
      GROUP BY DATE(created_at)
      ORDER BY date ASC
    `, [range]);

    // ── 6. Hourly sales today ────────────────────────────────────────────
    const hourlyData = await q(`
      SELECT
        HOUR(created_at)               AS hour,
        COALESCE(SUM(total_amount), 0) AS total
      FROM sales
      WHERE DATE(created_at) = CURDATE()
        AND is_void = 0
      GROUP BY HOUR(created_at)
      ORDER BY hour ASC
    `);

    // ── 7. Top selling products ──────────────────────────────────────────
    const topProducts = await q(`
      SELECT
        p.id,
        p.name,
        p.brand_name,
        SUM(si.quantity)              AS units_sold,
        SUM(si.quantity * si.price)   AS revenue
      FROM sale_items si
      JOIN products   p  ON p.id = si.product_id
      JOIN sales      s  ON s.id = si.sale_id
      WHERE s.created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
        AND s.is_void = 0
      GROUP BY p.id, p.name, p.brand_name
      ORDER BY revenue DESC
      LIMIT 15
    `, [range]);

    // ── 8. Category breakdown (by unit type as proxy) ───────────────────
    const categoryData = await q(`
      SELECT
        COALESCE(p.unit, 'Other')          AS name,
        SUM(si.quantity * si.price)        AS value
      FROM sale_items si
      JOIN products p ON p.id = si.product_id
      JOIN sales    s ON s.id = si.sale_id
      WHERE s.created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
        AND s.is_void = 0
      GROUP BY p.unit
      ORDER BY value DESC
      LIMIT 6
    `, [range]);

    // ── 9. Low stock items (detailed) ────────────────────────────────────
    const lowStockItems = await q(`
      SELECT id, name, brand_name, unit, stock_quantity, low_stock_alert
      FROM products
      WHERE stock_quantity <= low_stock_alert
        AND is_active = 1
      ORDER BY (stock_quantity / GREATEST(low_stock_alert, 1)) ASC
      LIMIT 50
    `);

    // ── 10. Expiring products ────────────────────────────────────────────
    const expiringItems = await q(`
      SELECT
        id, name, brand_name, unit, stock_quantity, expiry_date,
        DATEDIFF(expiry_date, CURDATE()) AS days_left
      FROM products
      WHERE expiry_date <= DATE_ADD(CURDATE(), INTERVAL 30 DAY)
        AND is_active = 1
      ORDER BY expiry_date ASC
      LIMIT 50
    `);

    // ── 11. Recent sales (with item count) ───────────────────────────────
    const recentSales = await q(`
      SELECT
        s.id, s.receipt_no, s.customer_name, s.total_amount,
        s.payment_method, s.created_at,
        u.name         AS cashier_name,
        COUNT(si.id)   AS item_count
      FROM sales s
      LEFT JOIN users      u  ON u.id = s.user_id
      LEFT JOIN sale_items si ON si.sale_id = s.id
      WHERE s.is_void = 0
      GROUP BY s.id, s.receipt_no, s.customer_name, s.total_amount, s.payment_method, s.created_at, u.name
      ORDER BY s.created_at DESC
      LIMIT 50
    `);

    // ── 12. Stock movements — last 14 days ───────────────────────────────
    const stockMovements = await q(`
      SELECT
        DATE(created_at)                                              AS date,
        SUM(CASE WHEN type = 'in'  THEN quantity ELSE 0 END)         AS inbound,
        SUM(CASE WHEN type IN ('out','sale') THEN quantity ELSE 0 END) AS outbound
      FROM stock_movements
      WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 14 DAY)
      GROUP BY DATE(created_at)
      ORDER BY date ASC
    `);

    // ── 13. Audit logs ───────────────────────────────────────────────────
    let auditLogs = [];
    try {
      auditLogs = await q(`
        SELECT
          al.id, al.action, al.table_name, al.record_id,
          al.details, al.ip_address, al.created_at,
          u.name AS user_name
        FROM audit_logs al
        LEFT JOIN users u ON u.id = al.user_id
        ORDER BY al.created_at DESC
        LIMIT 200
      `);
    } catch { /* audit_logs table may not exist yet */ }

    // ── 14. Login stats / security ───────────────────────────────────────
    let loginStats   = { success: 0, failed: 0, active: 0 };
    let securityEvents = [];
    try {
      const [ls] = await q(`
        SELECT
          SUM(CASE WHEN action = 'LOGIN_SUCCESS' THEN 1 ELSE 0 END) AS success,
          SUM(CASE WHEN action = 'LOGIN_FAILED'  THEN 1 ELSE 0 END) AS failed
        FROM audit_logs
        WHERE created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
      `);
      loginStats.success = Number(ls?.success || 0);
      loginStats.failed  = Number(ls?.failed  || 0);

      securityEvents = await q(`
        SELECT al.action AS event_type, u.name AS user_name,
               al.ip_address, al.details, al.created_at
        FROM audit_logs al
        LEFT JOIN users u ON u.id = al.user_id
        WHERE al.action IN ('LOGIN_FAILED','BRUTE_FORCE','UNAUTHORIZED')
          AND al.created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
        ORDER BY al.created_at DESC
        LIMIT 20
      `);
    } catch { /* silent */ }

    // active users (logged in last 15 min via refresh tokens)
    try {
      const [activeRow] = await q(`
        SELECT COUNT(DISTINCT user_id) AS active
        FROM refresh_tokens
        WHERE expires_at > NOW()
      `);
      loginStats.active = Number(activeRow?.active || 0);
    } catch { /* silent */ }

    // ── 15. Stock turnover (simple: units sold / avg stock) ──────────────
    let turnover = null;
    try {
      const [tRow] = await q(`
        SELECT
          ROUND(
            SUM(si.quantity) / NULLIF(AVG(p.stock_quantity), 0),
            2
          ) AS turnover
        FROM sale_items si
        JOIN products p ON p.id = si.product_id
        JOIN sales    s ON s.id = si.sale_id
        WHERE s.created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
          AND s.is_void = 0
      `);
      turnover = tRow?.turnover ?? null;
    } catch { /* silent */ }

    // ── 16. Total sales count (all-time) ─────────────────────────────────
    const [totalSalesRow] = await q(`
      SELECT COUNT(*) AS total FROM sales WHERE is_void = 0
    `);

    // ── RESPONSE ─────────────────────────────────────────────────────────
    return res.json({
      todaySales:    { revenue: Number(todayRow.revenue),   count: Number(todayRow.count)   },
      yesterdaySales:{ revenue: Number(yesterdayRow.revenue) },
      revenueTrend,
      monthSales:    { revenue: Number(monthRow.revenue),   count: Number(monthRow.count)   },
      totalProducts: Number(productRow.total       || 0),
      totalUnits:    Number(productRow.total_units || 0),
      outOfStock:    Number(productRow.out_of_stock || 0),
      lowStock:      Number(productRow.low_stock   || 0),
      expiring:      Number(productRow.expiring    || 0),
      stockValue:    Number(productRow.stock_value  || 0),
      retailValue:   Number(productRow.retail_value || 0),
      totalSales:    Number(totalSalesRow.total     || 0),
      turnover,
      salesChart,
      hourlyData,
      topProducts,
      categoryData,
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
    return res.status(500).json({ message: err.message });
  }
});

module.exports = router;