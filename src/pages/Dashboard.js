import { useState, useEffect, useCallback, useRef } from 'react';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell, Legend
} from 'recharts';
import api from '../utils/api';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';

// ── palette ────────────────────────────────────────────────────────────────
const C = {
  primary:   '#065f46',
  primary2:  '#047857',
  accent:    '#10b981',
  warn:      '#f59e0b',
  danger:    '#ef4444',
  info:      '#3b82f6',
  purple:    '#8b5cf6',
  bg:        '#f8fafc',
  card:      '#ffffff',
  border:    '#e2e8f0',
  text:      '#0f172a',
  muted:     '#64748b',
  light:     '#f1f5f9',
};

const PIE_COLORS = [C.primary, C.accent, C.info, C.warn, C.purple, C.danger];

// ── tiny helpers ────────────────────────────────────────────────────────────
const peso  = v => `₱${Number(v || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct   = (a, b) => b ? ((a / b) * 100).toFixed(1) : '0.0';
const fmtDate = d => d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
const fmtTime = d => d ? new Date(d).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' }) : '—';
const fmtDateTime = d => d ? `${fmtDate(d)} ${fmtTime(d)}` : '—';

// ── sub-components ──────────────────────────────────────────────────────────
const Badge = ({ children, color = C.primary }) => (
  <span style={{ background: color + '18', color, padding: '2px 9px', borderRadius: 20, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>
    {children}
  </span>
);

const Spinner = () => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '3rem', color: C.muted, gap: 10, fontSize: 14 }}>
    <span style={{ width: 20, height: 20, border: `2px solid ${C.border}`, borderTop: `2px solid ${C.primary}`, borderRadius: '50%', display: 'inline-block', animation: 'spin 0.8s linear infinite' }} />
    Loading...
  </div>
);

const StatCard = ({ label, value, sub, color = C.primary, trend, onClick }) => (
  <div onClick={onClick}
    style={{ background: C.card, borderRadius: 16, padding: '1.25rem 1.5rem', border: `1px solid ${C.border}`, borderLeft: `4px solid ${color}`, cursor: onClick ? 'pointer' : 'default', transition: 'box-shadow 0.15s', boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}
    onMouseEnter={e => onClick && (e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,0,0,0.10)')}
    onMouseLeave={e => (e.currentTarget.style.boxShadow = '0 1px 4px rgba(0,0,0,0.04)')}>
    <div style={{ fontSize: 11, color: C.muted, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
    <div style={{ fontSize: 26, fontWeight: 800, color: C.text, marginTop: 2, lineHeight: 1.1 }}>{value}</div>
    {sub && <div style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>{sub}</div>}
    {trend !== undefined && (
      <div style={{ fontSize: 11, color: trend >= 0 ? C.accent : C.danger, fontWeight: 600, marginTop: 3 }}>
        {trend >= 0 ? '▲' : '▼'} {Math.abs(trend).toFixed(1)}% vs yesterday
      </div>
    )}
  </div>
);

const SectionCard = ({ title, subtitle, children, action, noPad }) => (
  <div style={{ background: C.card, borderRadius: 16, border: `1px solid ${C.border}`, boxShadow: '0 1px 4px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
    {(title || action) && (
      <div style={{ padding: '1rem 1.5rem', borderBottom: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{title}</div>
          {subtitle && <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{subtitle}</div>}
        </div>
        {action}
      </div>
    )}
    <div style={noPad ? {} : { padding: '1rem 1.5rem' }}>{children}</div>
  </div>
);

const Modal = ({ open, onClose, title, subtitle, children, width = 560 }) => {
  useEffect(() => {
    if (!open) return;
    const h = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999, padding: '1rem' }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{ background: C.card, borderRadius: 18, width: '100%', maxWidth: width, maxHeight: '90vh', display: 'flex', flexDirection: 'column', boxShadow: '0 25px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexShrink: 0 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: C.text }}>{title}</div>
            {subtitle && <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{subtitle}</div>}
          </div>
          <button onClick={onClose} style={{ background: C.light, border: 'none', borderRadius: '50%', width: 28, height: 28, cursor: 'pointer', fontSize: 14, color: C.muted, flexShrink: 0 }}></button>
        </div>
        <div style={{ overflowY: 'auto', flex: 1, padding: '1.25rem 1.5rem' }}>{children}</div>
      </div>
    </div>
  );
};

// Pagination helper
const Paginator = ({ page, total, perPage, onChange }) => {
  const pages = Math.max(1, Math.ceil(total / perPage));
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12, fontSize: 12, color: C.muted }}>
      <span>Showing {total === 0 ? 0 : (page - 1) * perPage + 1}–{Math.min(page * perPage, total)} of {total}</span>
      <div style={{ display: 'flex', gap: 4 }}>
        <button onClick={() => onChange(Math.max(1, page - 1))} disabled={page === 1}
          style={{ padding: '4px 10px', border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, cursor: page === 1 ? 'not-allowed' : 'pointer', background: page === 1 ? C.light : C.card, color: page === 1 ? C.border : C.text }}>Prev</button>
        {Array.from({ length: Math.min(5, pages) }, (_, i) => {
          const p = pages <= 5 ? i + 1 : page <= 3 ? i + 1 : page >= pages - 2 ? pages - 4 + i : page - 2 + i;
          return (
            <button key={p} onClick={() => onChange(p)}
              style={{ padding: '4px 9px', border: `1px solid ${p === page ? C.primary : C.border}`, borderRadius: 6, fontSize: 12, cursor: 'pointer', background: p === page ? C.primary : C.card, color: p === page ? '#fff' : C.text, fontWeight: p === page ? 700 : 400 }}>{p}</button>
          );
        })}
        <button onClick={() => onChange(Math.min(pages, page + 1))} disabled={page === pages}
          style={{ padding: '4px 10px', border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, cursor: page === pages ? 'not-allowed' : 'pointer', background: page === pages ? C.light : C.card, color: page === pages ? C.border : C.text }}>Next</button>
      </div>
    </div>
  );
};

// ── MAIN COMPONENT ──────────────────────────────────────────────────────────
export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData]               = useState(null);
  const [loading, setLoading]         = useState(true);
  const [lastRefresh, setLastRefresh] = useState(new Date());
  const [autoRefresh, setAutoRefresh] = useState(true);
  const intervalRef                   = useRef(null);

  // Tabs
  const [activeTab, setActiveTab] = useState('overview'); // overview | analytics | stock | audit

  // Modals
  const [modal, setModal] = useState(null); // 'lowstock' | 'expiring' | 'audit' | 'product'
  const [modalData, setModalData] = useState(null);

  // Audit log table
  const [auditPage, setAuditPage]         = useState(1);
  const [auditFilter, setAuditFilter]     = useState('');
  const [auditSort, setAuditSort]         = useState({ key: 'created_at', dir: 'desc' });
  const AUDIT_PER_PAGE = 10;

  // Recent sales table
  const [salesPage, setSalesPage] = useState(1);
  const [salesSearch, setSalesSearch] = useState('');
  const SALES_PER_PAGE = 8;

  // Chart range
  const [chartRange, setChartRange] = useState(7); // 7 | 14 | 30

  const fetchData = useCallback(async () => {
    try {
      const { data: d } = await api.get(`/reports/dashboard?range=${chartRange}`);
      setData(d);
      setLastRefresh(new Date());
    } catch {
      // silent — layout already handles auth
    } finally {
      setLoading(false);
    }
  }, [chartRange]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Keyboard Shortcuts ──
  useEffect(() => {
    const handleKey = e => {
      const isInput = ['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName);
      if (isInput) return;
      // 1/2/3: switch tabs
      if (e.key === '1') { setActiveTab('overview');  return; }
      if (e.key === '2') { setActiveTab('analytics'); return; }
      if (e.key === '3') { setActiveTab('stock');     return; }
      // R: refresh
      if (e.key === 'r' || e.key === 'R') { fetchData(); return; }
      // Esc: close modal
      if (e.key === 'Escape') { setModal(null); return; }
      // P: print
      if ((e.key === 'p' || e.key === 'P') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); handlePrint(); return; }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [fetchData]);

  useEffect(() => {
    if (autoRefresh) {
      intervalRef.current = setInterval(fetchData, 30000);
    } else {
      clearInterval(intervalRef.current);
    }
    return () => clearInterval(intervalRef.current);
  }, [autoRefresh, fetchData]);

  if (loading) return <Layout><Spinner /></Layout>;
  if (!data)   return <Layout><div style={{ padding: '2rem', color: C.muted }}>Failed to load dashboard.</div></Layout>;

  // ── computed ──
  const salesData       = data.salesChart         || [];
  const lowStockItems   = data.lowStockItems       || [];
  const expiringItems   = data.expiringItems       || [];
  const recentSales     = data.recentSales         || [];
  const auditLogs       = data.auditLogs           || [];
  const topProducts     = data.topProducts         || [];
  const categoryData    = data.categoryBreakdown   || [];
  const stockMovements  = data.stockMovements      || [];
  const securityEvents  = data.securityEvents      || [];

  // filtered sales
  const filteredSales = recentSales.filter(s =>
    !salesSearch || s.receipt_no?.toLowerCase().includes(salesSearch.toLowerCase()) ||
    s.customer_name?.toLowerCase().includes(salesSearch.toLowerCase()) ||
    s.cashier_name?.toLowerCase().includes(salesSearch.toLowerCase())
  );
  const pagedSales = filteredSales.slice((salesPage - 1) * SALES_PER_PAGE, salesPage * SALES_PER_PAGE);

  // filtered audit
  const filteredAudit = auditLogs
    .filter(a => !auditFilter ||
      a.action?.toLowerCase().includes(auditFilter.toLowerCase()) ||
      a.user_name?.toLowerCase().includes(auditFilter.toLowerCase()) ||
      a.table_name?.toLowerCase().includes(auditFilter.toLowerCase())
    )
    .sort((a, b) => {
      const dir = auditSort.dir === 'asc' ? 1 : -1;
      return a[auditSort.key] > b[auditSort.key] ? dir : -dir;
    });
  const pagedAudit = filteredAudit.slice((auditPage - 1) * AUDIT_PER_PAGE, auditPage * AUDIT_PER_PAGE);

  const actionColor = action => {
    if (!action) return C.muted;
    const a = action.toUpperCase();
    if (a.includes('DELETE') || a.includes('REMOVE')) return C.danger;
    if (a.includes('CREATE') || a.includes('INSERT') || a.includes('ADD')) return C.accent;
    if (a.includes('UPDATE') || a.includes('EDIT')) return C.info;
    if (a.includes('LOGIN')) return C.primary;
    if (a.includes('FAIL') || a.includes('ERROR')) return C.danger;
    return C.muted;
  };

  const tabs = [
    { key: 'overview',   label: 'Overview' },
    { key: 'analytics',  label: 'Analytics' },
    { key: 'stock',      label: 'Stock Intel' },
  ];

  // ── PRINT ──
  const handlePrint = () => {
    const w = window.open('', '_blank');
    w.document.write(`<html><head><title>Dashboard Report – ManingDrugStore</title>
      <style>body{font-family:sans-serif;padding:2rem;color:#111}table{width:100%;border-collapse:collapse;margin-top:1rem}th,td{border:1px solid #ddd;padding:8px;text-align:left}th{background:#f5f5f5;font-weight:600}h2{margin-top:1.5rem}</style></head><body>
      <h1>ManingDrugStore — Dashboard Report</h1>
      <p>Generated: ${new Date().toLocaleString('en-PH')}</p>
      <h2>Summary</h2>
      <table><tr><th>Metric</th><th>Value</th></tr>
        <tr><td>Today's Revenue</td><td>${peso(data.todaySales?.revenue)}</td></tr>
        <tr><td>Transactions</td><td>${data.todaySales?.count || 0}</td></tr>
        <tr><td>Total Products</td><td>${data.totalProducts}</td></tr>
        <tr><td>Low Stock Items</td><td>${data.lowStock}</td></tr>
        <tr><td>Expiring Soon</td><td>${data.expiring}</td></tr>
        <tr><td>Total Stock Value</td><td>${peso(data.stockValue)}</td></tr>
      </table>
      <h2>Top Products</h2>
      <table><tr><th>Product</th><th>Units Sold</th><th>Revenue</th></tr>
        ${topProducts.map(p => `<tr><td>${p.name}</td><td>${p.units_sold}</td><td>${peso(p.revenue)}</td></tr>`).join('')}
      </table>
      <h2>Low Stock Alerts</h2>
      <table><tr><th>Product</th><th>Brand</th><th>Stock Qty</th><th>Alert Level</th></tr>
        ${lowStockItems.map(p => `<tr><td>${p.name}</td><td>${p.brand_name || '—'}</td><td>${p.stock_quantity}</td><td>${p.low_stock_alert}</td></tr>`).join('')}
      </table>
      <h2>Expiring Soon</h2>
      <table><tr><th>Product</th><th>Expiry Date</th><th>Days Left</th></tr>
        ${expiringItems.map(p => `<tr><td>${p.name}</td><td>${fmtDate(p.expiry_date)}</td><td>${p.days_left}</td></tr>`).join('')}
      </table>
      </body></html>`);
    w.document.close();
    w.print();
  };

  // ── RENDER ────────────────────────────────────────────────────────────────
  return (
    <Layout>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}@keyframes pulse{0%,100%{opacity:1}50%{opacity:.5}}`}</style>

      {/* ── Page Header ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: C.text, margin: 0 }}>Dashboard</h1>
          <p style={{ color: C.muted, fontSize: 13, marginTop: 3 }}>
            Welcome back, <strong>{user?.name || 'Admin'}</strong> · Last updated {fmtTime(lastRefresh)}
            <span style={{ marginLeft: 10, animation: autoRefresh ? 'pulse 2s ease-in-out infinite' : 'none', color: autoRefresh ? C.accent : C.muted }}>●</span>
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={() => setAutoRefresh(a => !a)}
            style={{ padding: '7px 14px', background: autoRefresh ? C.accent + '18' : C.light, color: autoRefresh ? C.primary : C.muted, border: `1px solid ${autoRefresh ? C.accent : C.border}`, borderRadius: 8, fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>
            {autoRefresh ? '⏸ Auto-refresh ON' : '▶ Auto-refresh OFF'}
          </button>
          <button onClick={fetchData}
            style={{ padding: '7px 14px', background: C.light, color: C.text, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>
            ↺ Refresh
          </button>
          <button onClick={handlePrint}
            style={{ padding: '7px 14px', background: C.primary, color: '#fff', border: 'none', borderRadius: 8, fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>
             Print Report
          </button>
        </div>
      </div>

      {/* ── Tabs ── */}
      <div style={{ marginBottom: '0.5rem' }}>
        <div style={{ display: 'flex', gap: 2, background: C.light, borderRadius: 12, padding: 4, width: 'fit-content', flexWrap: 'wrap' }}>
          {tabs.map(t => (
            <button key={t.key} onClick={() => setActiveTab(t.key)}
              style={{ padding: '7px 16px', background: activeTab === t.key ? C.card : 'transparent', color: activeTab === t.key ? C.primary : C.muted, border: 'none', borderRadius: 9, cursor: 'pointer', fontSize: 12, fontWeight: activeTab === t.key ? 700 : 500, boxShadow: activeTab === t.key ? '0 1px 4px rgba(0,0,0,0.08)' : 'none', transition: 'all 0.15s', whiteSpace: 'nowrap' }}>
              {t.label}
            </button>
          ))}
        </div>
        {/* Shortcut hints — below tabs */}
        <div style={{ display:'flex', gap:10, marginTop: 6, marginBottom:'0.75rem', flexWrap:'wrap' }}>
          {[
            { key:'1', desc:'Overview' },
            { key:'2', desc:'Analytics' },
            { key:'3', desc:'Stock Intel' },
            { key:'R', desc:'Refresh' },
            { key:'Esc', desc:'Close' },
          ].map(sc => (
            <div key={sc.key} style={{ display:'flex', alignItems:'center', gap:3, fontSize:10, color:C.muted }}>
              <span style={{ background:'#374151', color:'#e5e7eb', padding:'1px 6px', borderRadius:3, fontWeight:700, border:'1px solid #4b5563', fontSize:9 }}>{sc.key}</span>
              <span>{sc.desc}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ════════════════ OVERVIEW TAB ════════════════ */}
      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* Stat cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            <StatCard label="Today's Revenue"  value={peso(data.todaySales?.revenue)} sub={`${data.todaySales?.count || 0} transactions`} color={C.primary} trend={data.revenueTrend} />
            <StatCard label="Total Products"   value={data.totalProducts} sub={`${Number(data.totalUnits || 0).toLocaleString()} total units`} color={C.info} />
            <StatCard label="Cost Value"       value={peso(data.stockValue)} sub="Total inventory cost" color={C.purple} />
            <StatCard label="Retail Value"     value={peso(data.retailValue)} sub="Potential revenue" color={C.accent} />
            <StatCard label="Out of Stock"     value={data.outOfStock ?? 0} sub="Need immediate restock" color={C.danger} onClick={() => setModal('lowstock')} />
            <StatCard label="Low Stock"        value={data.lowStock} sub="Need restocking" color={C.warn} onClick={() => setModal('lowstock')} />
            <StatCard label="Expiring Soon"    value={data.expiring} sub="Within 30 days" color={C.danger} onClick={() => setModal('expiring')} />
            <StatCard label="This Month"       value={peso(data.monthSales?.revenue)} sub={`${data.monthSales?.count || 0} transactions`} color={C.purple} />
            <StatCard label="Total Sales"      value={Number(data.totalSales || 0).toLocaleString()} sub="All-time transactions" color={C.info} />
            <StatCard label="Avg. Transaction" value={peso(data.todaySales?.count ? data.todaySales.revenue / data.todaySales.count : 0)} sub="Today's average" color={C.accent} />
          </div>

          {/* Charts row */}
          <div style={{ display: 'grid', gridTemplateColumns: '1.8fr 1fr', gap: 16 }}>
            <SectionCard
              title={`Sales — Last ${chartRange} Days`}
              subtitle="Daily revenue trend"
              action={
                <div style={{ display: 'flex', gap: 4 }}>
                  {[7, 14, 30].map(r => (
                    <button key={r} onClick={() => setChartRange(r)}
                      style={{ padding: '4px 10px', border: `1px solid ${r === chartRange ? C.primary : C.border}`, borderRadius: 6, fontSize: 11, cursor: 'pointer', background: r === chartRange ? C.primary : C.card, color: r === chartRange ? '#fff' : C.muted, fontWeight: r === chartRange ? 700 : 400 }}>
                      {r}d
                    </button>
                  ))}
                </div>
              }>
              <ResponsiveContainer width="100%" height={210}>
                <LineChart data={salesData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={C.border} />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={d => {
                    try { return new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }); } catch { return d; }
                  }} />
                  <YAxis tick={{ fontSize: 10 }} tickFormatter={v => `₱${v >= 1000 ? (v/1000).toFixed(1)+'k' : v}`} />
                  <Tooltip formatter={v => [peso(v), 'Revenue']} labelFormatter={d => {
                    try { return new Date(d).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' }); } catch { return d; }
                  }} contentStyle={{ borderRadius: 10, border: `1px solid ${C.border}`, fontSize: 12 }} />
                  <Line type="monotone" dataKey="total" stroke={C.primary} strokeWidth={2.5} dot={{ r: 4, fill: C.primary }} activeDot={{ r: 6 }} />
                </LineChart>
              </ResponsiveContainer>
            </SectionCard>

            <SectionCard title="Category Breakdown" subtitle="Revenue by product type">
              {categoryData.length > 0 ? (
                <ResponsiveContainer width="100%" height={210}>
                  <PieChart>
                    <Pie data={categoryData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={75} label={({ name, percent }) => `${name} ${(percent*100).toFixed(0)}%`} labelLine={false} style={{ fontSize: 10 }}>
                      {categoryData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                    </Pie>
                    <Tooltip formatter={v => peso(v)} contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div style={{ textAlign: 'center', padding: '2rem', color: C.muted, fontSize: 13 }}>No category data yet</div>
              )}
            </SectionCard>
          </div>

          {/* Recent Sales */}
          <SectionCard
            title="Recent Sales"
            subtitle="Latest transactions"
            action={
              <input value={salesSearch} onChange={e => { setSalesSearch(e.target.value); setSalesPage(1); }}
                placeholder="Search receipt, customer..."
                style={{ padding: '6px 12px', border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, color: C.text, width: 200 }} />
            }
            noPad>
            <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: 320 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 600 }}>
              <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
                <tr style={{ background: C.light }}>
                  {['#', 'Receipt No.', 'Customer', 'Amount', 'Items', 'Cashier', 'Date', 'Time'].map(h => (
                    <th key={h} style={{ padding: '9px 14px', textAlign: 'left', color: C.muted, fontWeight: 600, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pagedSales.length === 0 ? (
                  <tr><td colSpan={8} style={{ padding: '2rem', textAlign: 'center', color: C.muted, fontSize: 13 }}>No sales found</td></tr>
                ) : pagedSales.map((s, i) => (
                  <tr key={s.receipt_no} style={{ borderBottom: `1px solid ${C.border}`, background: i % 2 === 0 ? '#fff' : C.bg, cursor: 'pointer' }}
                    onMouseEnter={e => e.currentTarget.style.background = C.primary + '08'}
                    onMouseLeave={e => e.currentTarget.style.background = i % 2 === 0 ? '#fff' : C.bg}
                    onClick={() => { setModalData(s); setModal('sale'); }}>
                    <td style={{ padding: '10px 14px', color: C.muted, fontSize: 11, fontWeight: 600 }}>{(salesPage - 1) * SALES_PER_PAGE + i + 1}</td>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: C.primary, fontFamily: 'monospace', fontSize: 12 }}>{s.receipt_no}</td>
                    <td style={{ padding: '10px 14px' }}>{s.customer_name || 'Walk-in'}</td>
                    <td style={{ padding: '10px 14px', fontWeight: 700 }}>{peso(s.total_amount)}</td>
                    <td style={{ padding: '10px 14px', color: C.muted }}>{s.item_count || '—'}</td>
                    <td style={{ padding: '10px 14px', color: C.muted }}>{s.cashier_name}</td>
                    <td style={{ padding: '10px 14px', color: C.muted, fontSize: 12 }}>{fmtDate(s.created_at)}</td>
                    <td style={{ padding: '10px 14px', color: C.muted, fontSize: 12 }}>{fmtTime(s.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <div style={{ padding: '0 14px 12px' }}>
              <Paginator page={salesPage} total={filteredSales.length} perPage={SALES_PER_PAGE} onChange={setSalesPage} />
            </div>
          </SectionCard>
        </div>
      )}

      {/* ════════════════ ANALYTICS TAB ════════════════ */}
      {activeTab === 'analytics' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            {/* Top Products */}
            <SectionCard title=" Top Selling Products" subtitle={`Last ${chartRange} days`} noPad>
              <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: 340 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
                  <tr style={{ background: C.light }}>
                    {['#', 'Product', 'Units', 'Revenue', 'Share'].map(h => (
                      <th key={h} style={{ padding: '9px 14px', textAlign: h === 'Revenue' || h === 'Units' || h === 'Share' ? 'right' : 'left', color: C.muted, fontWeight: 600, fontSize: 11, textTransform: 'uppercase' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {topProducts.length === 0
                    ? <tr><td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: C.muted, fontSize: 13 }}>No sales data</td></tr>
                    : topProducts.slice(0, 10).map((p, i) => (
                      <tr key={p.id} style={{ borderBottom: `1px solid ${C.border}`, background: i % 2 === 0 ? '#fff' : C.bg }}>
                        <td style={{ padding: '9px 14px', color: C.muted, fontWeight: 700, fontSize: 12 }}>{i + 1}</td>
                        <td style={{ padding: '9px 14px' }}>
                          <div style={{ fontWeight: 600, color: C.text }}>{p.name}</div>
                          <div style={{ fontSize: 11, color: C.muted }}>{p.brand_name}</div>
                        </td>
                        <td style={{ padding: '9px 14px', textAlign: 'right', fontWeight: 600, color: C.primary }}>{p.units_sold}</td>
                        <td style={{ padding: '9px 14px', textAlign: 'right', fontWeight: 700 }}>{peso(p.revenue)}</td>
                        <td style={{ padding: '9px 14px', textAlign: 'right' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
                            <div style={{ width: 50, height: 6, background: C.border, borderRadius: 3, overflow: 'hidden' }}>
                              <div style={{ width: `${pct(p.revenue, topProducts[0]?.revenue)}%`, height: '100%', background: C.primary, borderRadius: 3 }} />
                            </div>
                            <span style={{ fontSize: 11, color: C.muted, width: 32, textAlign: 'right' }}>{pct(p.revenue, data.monthSales?.revenue)}%</span>
                          </div>
                        </td>
                      </tr>
                    ))
                  }
                </tbody>
              </table>
              </div>
            </SectionCard>

            {/* Sales by hour bar chart */}
            <SectionCard title="⏰ Sales by Hour" subtitle="Today's hourly distribution">
              {(data.hourlyData || []).length > 0 ? (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={data.hourlyData || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke={C.border} />
                    <XAxis dataKey="hour" tick={{ fontSize: 10 }} tickFormatter={h => `${h}:00`} />
                    <YAxis tick={{ fontSize: 10 }} tickFormatter={v => `₱${v}`} />
                    <Tooltip formatter={v => [peso(v), 'Revenue']} labelFormatter={h => `${h}:00–${h+1}:00`} contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                    <Bar dataKey="total" fill={C.primary} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div style={{ textAlign: 'center', padding: '3rem', color: C.muted, fontSize: 13 }}>No hourly data yet today</div>
              )}
            </SectionCard>
          </div>

          {/* Stock movements chart */}
          <SectionCard title=" Stock Movements" subtitle="Inbound vs Outbound — last 14 days">
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={stockMovements}>
                <CartesianGrid strokeDasharray="3 3" stroke={C.border} />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={d => { try { return new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }); } catch { return d; }}} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                <Legend />
                <Bar dataKey="inbound"  name="Inbound"  fill={C.accent}  radius={[3,3,0,0]} />
                <Bar dataKey="outbound" name="Outbound" fill={C.danger}   radius={[3,3,0,0]} />
              </BarChart>
            </ResponsiveContainer>
          </SectionCard>
        </div>
      )}

      {/* ════════════════ STOCK INTEL TAB ════════════════ */}
      {activeTab === 'stock' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            {/* Low Stock */}
            <SectionCard title=" Low Stock Alerts" subtitle={`${lowStockItems.length} items need restocking`} noPad>
              {lowStockItems.length === 0
                ? <div style={{ padding: '2rem', textAlign: 'center', color: C.muted, fontSize: 13 }}> All stocks sufficient</div>
                : <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead><tr style={{ background: C.light }}>
                      {['Product', 'Brand', 'Stock', 'Alert', 'Severity'].map(h => (
                        <th key={h} style={{ padding: '8px 14px', textAlign: 'left', color: C.muted, fontWeight: 600, fontSize: 11, textTransform: 'uppercase' }}>{h}</th>
                      ))}
                    </tr></thead>
                    <tbody>
                      {lowStockItems.map((p, i) => {
                        const sev = p.stock_quantity <= 0 ? 'danger' : p.stock_quantity <= p.low_stock_alert / 2 ? 'high' : 'medium';
                        const sevColor = sev === 'danger' ? C.danger : sev === 'high' ? C.warn : '#f59e0b';
                        return (
                          <tr key={p.id} style={{ borderBottom: `1px solid ${C.border}`, background: i % 2 === 0 ? '#fff' : C.bg }}>
                            <td style={{ padding: '9px 14px', fontWeight: 600 }}>{p.name}</td>
                            <td style={{ padding: '9px 14px', color: C.muted, fontSize: 12 }}>{p.brand_name || '—'}</td>
                            <td style={{ padding: '9px 14px', fontWeight: 700, color: p.stock_quantity <= 0 ? C.danger : C.warn }}>{p.stock_quantity}</td>
                            <td style={{ padding: '9px 14px', color: C.muted }}>{p.low_stock_alert}</td>
                            <td style={{ padding: '9px 14px' }}>
                              <Badge color={sevColor}>{sev === 'danger' ? 'Out of Stock' : sev === 'high' ? 'Critical' : 'Low'}</Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
              }
            </SectionCard>

            {/* Expiring */}
            <SectionCard title="⏰ Expiring Products" subtitle={`${expiringItems.length} items expiring within 30 days`} noPad>
              {expiringItems.length === 0
                ? <div style={{ padding: '2rem', textAlign: 'center', color: C.muted, fontSize: 13 }}> No products expiring soon</div>
                : <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead><tr style={{ background: C.light }}>
                      {['Product', 'Expiry Date', 'Days Left', 'Stock'].map(h => (
                        <th key={h} style={{ padding: '8px 14px', textAlign: 'left', color: C.muted, fontWeight: 600, fontSize: 11, textTransform: 'uppercase' }}>{h}</th>
                      ))}
                    </tr></thead>
                    <tbody>
                      {expiringItems.map((p, i) => {
                        const days = p.days_left ?? Math.ceil((new Date(p.expiry_date) - new Date()) / 86400000);
                        const expired = days < 0;
                        const urgent  = days >= 0 && days <= 7;
                        return (
                          <tr key={p.id} style={{ borderBottom: `1px solid ${C.border}`, background: expired ? '#fff5f5' : i % 2 === 0 ? '#fff' : C.bg }}>
                            <td style={{ padding: '9px 14px', fontWeight: 600 }}>{p.name}</td>
                            <td style={{ padding: '9px 14px', color: expired ? C.danger : C.muted, fontSize: 12, fontWeight: expired ? 700 : 400 }}>{fmtDate(p.expiry_date)}</td>
                            <td style={{ padding: '9px 14px' }}>
                              <Badge color={expired ? C.danger : urgent ? C.warn : C.info}>{expired ? 'Expired' : `${days}d`}</Badge>
                            </td>
                            <td style={{ padding: '9px 14px', color: C.muted }}>{p.stock_quantity}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
              }
            </SectionCard>
          </div>

          {/* Stock value summary */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            <StatCard label="Total Stock Value"    value={peso(data.stockValue)}       sub="Cost price basis" color={C.primary} />
            <StatCard label="Retail Stock Value"   value={peso(data.retailValue)}      sub="Selling price basis" color={C.info} />
            <StatCard label="Potential Profit"     value={peso((data.retailValue || 0) - (data.stockValue || 0))} sub="If all sold" color={C.accent} />
            <StatCard label="Stock Turnover"       value={`${data.turnover || '—'}`}  sub="Times per month" color={C.purple} />
          </div>
        </div>
      )}



      {/* ════ MODALS ════ */}

      {/* Low Stock Modal */}
      <Modal open={modal === 'lowstock'} onClose={() => setModal(null)} title=" Low Stock Items" subtitle={`${lowStockItems.length} products need restocking`} width={640}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead><tr style={{ background: C.light }}>
            {['Product', 'Brand', 'Unit', 'Stock Qty', 'Alert At', 'Status'].map(h => (
              <th key={h} style={{ padding: '8px 12px', textAlign: 'left', color: C.muted, fontWeight: 600, fontSize: 11, textTransform: 'uppercase' }}>{h}</th>
            ))}
          </tr></thead>
          <tbody>
            {lowStockItems.map((p, i) => (
              <tr key={p.id} style={{ borderBottom: `1px solid ${C.border}`, background: i % 2 === 0 ? '#fff' : C.bg }}>
                <td style={{ padding: '9px 12px', fontWeight: 600 }}>{p.name}</td>
                <td style={{ padding: '9px 12px', color: C.muted }}>{p.brand_name || '—'}</td>
                <td style={{ padding: '9px 12px', color: C.muted, textTransform: 'capitalize' }}>{p.unit}</td>
                <td style={{ padding: '9px 12px', fontWeight: 700, color: p.stock_quantity <= 0 ? C.danger : C.warn }}>{p.stock_quantity}</td>
                <td style={{ padding: '9px 12px', color: C.muted }}>{p.low_stock_alert}</td>
                <td style={{ padding: '9px 12px' }}>
                  <Badge color={p.stock_quantity <= 0 ? C.danger : C.warn}>{p.stock_quantity <= 0 ? 'Out of Stock' : 'Low Stock'}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Modal>

      {/* Expiring Modal */}
      <Modal open={modal === 'expiring'} onClose={() => setModal(null)} title="⏰ Expiring Products" subtitle={`${expiringItems.length} products expiring within 30 days`} width={600}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead><tr style={{ background: C.light }}>
            {['Product', 'Brand', 'Expiry Date', 'Days Left', 'Stock'].map(h => (
              <th key={h} style={{ padding: '8px 12px', textAlign: 'left', color: C.muted, fontWeight: 600, fontSize: 11, textTransform: 'uppercase' }}>{h}</th>
            ))}
          </tr></thead>
          <tbody>
            {expiringItems.map((p, i) => {
              const days = p.days_left ?? Math.ceil((new Date(p.expiry_date) - new Date()) / 86400000);
              return (
                <tr key={p.id} style={{ borderBottom: `1px solid ${C.border}`, background: days < 0 ? '#fff5f5' : i % 2 === 0 ? '#fff' : C.bg }}>
                  <td style={{ padding: '9px 12px', fontWeight: 600 }}>{p.name}</td>
                  <td style={{ padding: '9px 12px', color: C.muted }}>{p.brand_name || '—'}</td>
                  <td style={{ padding: '9px 12px', color: days < 0 ? C.danger : C.muted }}>{fmtDate(p.expiry_date)}</td>
                  <td style={{ padding: '9px 12px' }}>
                    <Badge color={days < 0 ? C.danger : days <= 7 ? C.warn : C.info}>{days < 0 ? `Expired ${Math.abs(days)}d ago` : `${days} days`}</Badge>
                  </td>
                  <td style={{ padding: '9px 12px', color: C.muted }}>{p.stock_quantity}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Modal>

      {/* Sale Detail Modal */}
      <Modal open={modal === 'sale'} onClose={() => setModal(null)} title={`Receipt: ${modalData?.receipt_no}`} subtitle={fmtDateTime(modalData?.created_at)} width={460}>
        {modalData && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[
              { label: 'Customer',   value: modalData.customer_name || 'Walk-in' },
              { label: 'Cashier',    value: modalData.cashier_name },
              { label: 'Total',      value: peso(modalData.total_amount), bold: true, color: C.primary },
              { label: 'Payment',    value: modalData.payment_method || '—' },
              { label: 'Items',      value: modalData.item_count || '—' },
              { label: 'Date/Time',  value: fmtDateTime(modalData.created_at) },
            ].map(({ label, value, bold, color }) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: `1px solid ${C.border}` }}>
                <span style={{ color: C.muted, fontSize: 13 }}>{label}</span>
                <span style={{ fontWeight: bold ? 700 : 500, color: color || C.text, fontSize: 13 }}>{value}</span>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </Layout>
  );
}