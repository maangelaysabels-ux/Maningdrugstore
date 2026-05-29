// pages/Reports.js — Full Reports Page (Owner only)
import { useState, useEffect, useCallback } from 'react';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell, Legend, AreaChart, Area,
} from 'recharts';
import api from '../utils/api';
import Layout from '../components/Layout';

// ── Palette ───────────────────────────────────────────────────────────────────
const C = {
  primary: '#065f46', primary2: '#047857', accent: '#10b981',
  warn: '#f59e0b', danger: '#ef4444', info: '#3b82f6', purple: '#8b5cf6',
  bg: '#f8fafc', card: '#ffffff', border: '#e2e8f0',
  text: '#0f172a', muted: '#64748b', light: '#f1f5f9',
};
const PIE_COLORS = [C.primary, C.accent, C.info, C.warn, C.purple, C.danger, '#ec4899', '#14b8a6'];

// ── Helpers ───────────────────────────────────────────────────────────────────
const peso    = v => `₱${Number(v || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num     = v => Number(v || 0).toLocaleString('en-PH');
const fmtDate = d => d ? new Date(d).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
const fmtDT   = d => d ? new Date(d).toLocaleString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

const currentYear  = new Date().getFullYear();
const currentMonth = new Date().getMonth() + 1;
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const YEARS  = Array.from({ length: 6 }, (_, i) => currentYear - i);

// ── Sub-components ────────────────────────────────────────────────────────────
const Spinner = () => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '3rem', color: C.muted, gap: 10 }}>
    <span style={{ width: 20, height: 20, border: `2px solid ${C.border}`, borderTop: `2px solid ${C.primary}`, borderRadius: '50%', display: 'inline-block', animation: 'spin 0.8s linear infinite' }} />
    Loading report...
  </div>
);

const KPI = ({ label, value, sub, color = C.primary, trend }) => (
  <div style={{ background: color + '12', borderRadius: 16, padding: '1.25rem 1.5rem', border: `1.5px solid ${color}30`, boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}>
    <div style={{ fontSize: 11, color: color, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
    <div style={{ fontSize: 24, fontWeight: 800, color: C.text, marginTop: 2, lineHeight: 1.1 }}>{value}</div>
    {sub   && <div style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>{sub}</div>}
    {trend !== undefined && (
      <div style={{ fontSize: 11, fontWeight: 700, marginTop: 3, color: trend >= 0 ? C.accent : C.danger }}>
        {trend >= 0 ? '▲' : '▼'} {Math.abs(trend).toFixed(1)}% vs previous
      </div>
    )}
  </div>
);

const SCard = ({ title, subtitle, children, action, noPad }) => (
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

const TH = ({ children, right }) => (
  <th style={{ padding: '9px 14px', textAlign: right ? 'right' : 'left', color: C.muted, fontWeight: 600, fontSize: 11, borderBottom: `1px solid ${C.border}`, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap', background: C.light }}>{children}</th>
);
const TD = ({ children, right, bold, color, mono }) => (
  <td style={{ padding: '9px 14px', textAlign: right ? 'right' : 'left', fontWeight: bold ? 700 : 400, color: color || C.text, fontFamily: mono ? 'monospace' : 'inherit', fontSize: 13 }}>{children}</td>
);

const Badge = ({ label, bg, color }) => (
  <span style={{ background: bg, color, padding: '2px 9px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}>{label}</span>
);

const Paginator = ({ page, total, perPage, onChange }) => {
  const pages = Math.max(1, Math.ceil(total / perPage));
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12, fontSize: 12, color: C.muted }}>
      <span>Showing {total === 0 ? 0 : (page-1)*perPage+1}–{Math.min(page*perPage, total)} of {total}</span>
      <div style={{ display: 'flex', gap: 4 }}>
        <button onClick={() => onChange(Math.max(1, page-1))} disabled={page===1}
          style={{ padding:'4px 10px', border:`1px solid ${C.border}`, borderRadius:6, fontSize:12, cursor:page===1?'not-allowed':'pointer', background:page===1?C.light:C.card }}>Prev</button>
        {Array.from({ length: Math.min(5, pages) }, (_,i) => {
          const p = pages<=5 ? i+1 : page<=3 ? i+1 : page>=pages-2 ? pages-4+i : page-2+i;
          return <button key={p} onClick={() => onChange(p)}
            style={{ padding:'4px 9px', border:`1px solid ${p===page?C.primary:C.border}`, borderRadius:6, fontSize:12, cursor:'pointer', background:p===page?C.primary:C.card, color:p===page?'#fff':C.text, fontWeight:p===page?700:400 }}>{p}</button>;
        })}
        <button onClick={() => onChange(Math.min(pages, page+1))} disabled={page===pages}
          style={{ padding:'4px 10px', border:`1px solid ${C.border}`, borderRadius:6, fontSize:12, cursor:page===pages?'not-allowed':'pointer', background:page===pages?C.light:C.card }}>Next</button>
      </div>
    </div>
  );
};

// ── Custom Tooltip for charts ─────────────────────────────────────────────────
const ChartTooltip = ({ active, payload, label, isCurrency = true }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: '#1e293b', borderRadius: 10, padding: '10px 14px', fontSize: 12, color: '#fff', boxShadow: '0 4px 20px rgba(0,0,0,0.3)' }}>
      <div style={{ fontWeight: 700, marginBottom: 6, color: '#94a3b8' }}>{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ color: p.color, marginBottom: 2 }}>
          {p.name}: <strong>{isCurrency ? peso(p.value) : num(p.value)}</strong>
        </div>
      ))}
    </div>
  );
};

// ── INP styles ────────────────────────────────────────────────────────────────
const SEL = { padding: '7px 12px', border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13, outline: 'none', background: C.card, color: C.text, cursor: 'pointer' };
const INP = { padding: '7px 12px', border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13, outline: 'none', background: C.card, color: C.text };

// ─────────────────────────────────────────────────────────────────────────────
//  MAIN COMPONENT
// ─────────────────────────────────────────────────────────────────────────────
export default function Reports() {
  const [tab, setTab] = useState('sales');   // sales | inventory | audit | print

  // ── Sales filter state ────────────────────────────────────────────────────
  const [period, setPeriod]     = useState('daily');
  const [dateFrom, setDateFrom] = useState(() => new Date(new Date().setDate(1)).toISOString().slice(0,10));
  const [dateTo, setDateTo]     = useState(() => new Date().toISOString().slice(0,10));
  const [year, setYear]         = useState(currentYear);
  const [month, setMonth]       = useState(currentMonth);

  // ── Data ─────────────────────────────────────────────────────────────────
  const [salesData, setSalesData]       = useState(null);
  const [inventoryData, setInventory]   = useState(null);
  const [auditData, setAuditData]       = useState([]);
  const [auditTotal, setAuditTotal]     = useState(0);
  const [loading, setLoading]           = useState(false);
  const [invLoading, setInvLoading]     = useState(false);

  // ── Audit filters ─────────────────────────────────────────────────────────
  const [auditAction, setAuditAction]   = useState('');
  const [auditTable, setAuditTable]     = useState('');
  const [auditUser, setAuditUser]       = useState('');
  const [auditFrom, setAuditFrom]       = useState('');
  const [auditTo, setAuditTo]           = useState('');
  const [auditPage, setAuditPage]       = useState(1);
  const AUDIT_PER_PAGE = 20;

  // ── Inventory filters ─────────────────────────────────────────────────────
  const [invSearch, setInvSearch]       = useState('');
  const [invStock, setInvStock]         = useState('');
  const [invExpiry, setInvExpiry]       = useState('');
  const [invPage, setInvPage]           = useState(1);
  const INV_PER_PAGE = 20;

  // ── Top products sort ─────────────────────────────────────────────────────
  const [topSort, setTopSort] = useState('revenue'); // revenue | units_sold | gross_profit

  // ── Build sales params ────────────────────────────────────────────────────
  const buildSalesParams = useCallback(() => {
    const p = { period };
    if (period === 'daily') {
      p.date_from = dateFrom;
      p.date_to   = dateTo;
    } else if (period === 'monthly') {
      const lastDay = new Date(year, month, 0).getDate();
      p.date_from = `${year}-${String(month).padStart(2,'0')}-01`;
      p.date_to   = `${year}-${String(month).padStart(2,'0')}-${lastDay}`;
    } else if (period === 'weekly') {
      p.year = year;
    } else if (period === 'yearly') {
      p.date_from = `${year}-01-01`;
      p.date_to   = `${year}-12-31`;
    }
    return p;
  }, [period, dateFrom, dateTo, year, month]);

  // ── Fetch sales summary ────────────────────────────────────────────────────
  const loadSales = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/reports/sales-summary', { params: buildSalesParams() });
      setSalesData(data);
    } catch {}
    finally { setLoading(false); }
  }, [buildSalesParams]);

  // ── Fetch inventory ────────────────────────────────────────────────────────
  const loadInventory = useCallback(async () => {
    setInvLoading(true);
    try {
      const { data } = await api.get('/reports/inventory');
      setInventory(data);
    } catch {}
    finally { setInvLoading(false); }
  }, []);

  // ── Fetch audit ────────────────────────────────────────────────────────────
  const loadAudit = useCallback(async () => {
    try {
      const params = { page: auditPage, limit: AUDIT_PER_PAGE };
      if (auditAction) params.action     = auditAction;
      if (auditTable)  params.table_name = auditTable;
      if (auditUser)   params.user_id    = auditUser;
      if (auditFrom)   params.date_from  = auditFrom;
      if (auditTo)     params.date_to    = auditTo;
      const { data } = await api.get('/reports/audit', { params });
      setAuditData(data.logs || []);
      setAuditTotal(data.total || 0);
    } catch {}
  }, [auditPage, auditAction, auditTable, auditUser, auditFrom, auditTo]);

  useEffect(() => { if (tab === 'sales')     loadSales();     }, [loadSales,     tab]);
  useEffect(() => { if (tab === 'inventory') loadInventory(); }, [loadInventory, tab]);
  useEffect(() => { if (tab === 'audit')     loadAudit();     }, [loadAudit,     tab]);

  // ── Keyboard Shortcuts ──
  useEffect(() => {
    const handleKey = e => {
      const isInput = ['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName);
      if (e.key === 'Escape' && isInput) { document.activeElement.blur(); return; }
      if (isInput) return;
      // 1/2/3: switch tabs
      if (e.key === '1') { setTab('sales');     return; }
      if (e.key === '2') { setTab('inventory'); return; }
      if (e.key === '3') { setTab('audit');     return; }
      // ← →: prev/next page (inventory tab)
      if (e.key === 'ArrowLeft')  { e.preventDefault(); setInvPage(p => Math.max(1, p - 1)); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); setInvPage(p => p + 1); return; }
      // Ctrl+P: print
      if ((e.key === 'p' || e.key === 'P') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); window.print(); return; }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [tab]);

  // ── Inventory filtered ────────────────────────────────────────────────────
  const allProducts = inventoryData?.products || [];
  const filteredInv = allProducts.filter(p => {
    const matchSearch = !invSearch || p.name.toLowerCase().includes(invSearch.toLowerCase()) || p.brand_name?.toLowerCase().includes(invSearch.toLowerCase()) || p.barcode?.includes(invSearch);
    const matchStock  = !invStock  || p.stock_status === invStock;
    const matchExpiry = !invExpiry || p.expiry_status === invExpiry;
    return matchSearch && matchStock && matchExpiry;
  });
  const invStart   = (invPage - 1) * INV_PER_PAGE;
  const invSlice   = filteredInv.slice(invStart, invStart + INV_PER_PAGE);

  // ── Computed ──────────────────────────────────────────────────────────────
  const summary    = salesData?.summary    || {};
  const byPeriod   = salesData?.byPeriod   || [];
  const topProducts= (salesData?.topProducts || [])
    .sort((a,b) => Number(b[topSort]) - Number(a[topSort]));

  const invTotalValue  = allProducts.reduce((s,p) => s + Number(p.stock_value||0), 0);
  const invRetailValue = allProducts.reduce((s,p) => s + Number(p.retail_value||0), 0);
  const outOfStock     = allProducts.filter(p => p.stock_status === 'Out of Stock').length;
  const lowStock       = allProducts.filter(p => p.stock_status === 'Low Stock').length;
  const expiring       = allProducts.filter(p => p.expiry_status === 'Expiring Soon').length;
  const expired        = allProducts.filter(p => p.expiry_status === 'Expired').length;

  // ── Action color helper ───────────────────────────────────────────────────
  const actionColor = a => {
    if (!a) return { bg: C.light, c: C.muted };
    if (a.includes('DELETE') || a.includes('VOID') || a.includes('ARCHIVE'))  return { bg: '#fee2e2', c: '#dc2626' };
    if (a.includes('CREATE') || a.includes('SALE') || a.includes('RESTORE')) return { bg: '#dcfce7', c: '#16a34a' };
    if (a.includes('UPDATE') || a.includes('STOCK'))                          return { bg: '#dbeafe', c: '#2563eb' };
    if (a.includes('LOGIN'))  return { bg: '#f3e8ff', c: '#7c3aed' };
    return { bg: C.light, c: C.muted };
  };

  // ── Print helpers ─────────────────────────────────────────────────────────
  const printSalesReport = () => {
    const rows = topProducts.map(p => `
      <tr>
        <td>${p.product_name||p.name}</td>
        <td style="text-align:right">${num(p.units_sold)}</td>
        <td style="text-align:right">₱${Number(p.revenue||0).toFixed(2)}</td>
        <td style="text-align:right">₱${Number(p.cogs||0).toFixed(2)}</td>
        <td style="text-align:right">₱${Number(p.gross_profit||0).toFixed(2)}</td>
      </tr>`).join('');

    const periodRows = byPeriod.map(r => `
      <tr>
        <td>${r.period_label}</td>
        <td style="text-align:right">${num(r.transactions)}</td>
        <td style="text-align:right">₱${Number(r.revenue||0).toFixed(2)}</td>
        <td style="text-align:right">₱${Number(r.discounts||0).toFixed(2)}</td>
        <td style="text-align:right">₱${Number(r.cogs||0).toFixed(2)}</td>
        <td style="text-align:right">₱${Number(r.net_income||0).toFixed(2)}</td>
      </tr>`).join('');

    const w = window.open('', '_blank');
    w.document.write(`
      <html><head><title>Sales Report — ManingDrugStore</title>
      <style>
        *{box-sizing:border-box} body{font-family:sans-serif;font-size:12px;margin:24px;color:#111}
        h1{font-size:20px;margin:0} .sub{color:#666;font-size:11px;margin-bottom:16px}
        .kpi-row{display:flex;gap:12px;margin-bottom:20px;flex-wrap:wrap}
        .kpi{border:1px solid #ddd;border-radius:8px;padding:10px 16px;flex:1;min-width:140px}
        .kpi-label{font-size:10px;color:#666;text-transform:uppercase;font-weight:600}
        .kpi-val{font-size:18px;font-weight:800;margin-top:2px}
        table{width:100%;border-collapse:collapse;margin-bottom:24px}
        th{background:#065f46;color:#fff;padding:7px 10px;text-align:left;font-size:11px}
        th.r,td.r{text-align:right}
        td{padding:6px 10px;border-bottom:1px solid #eee;font-size:12px}
        tr:nth-child(even)td{background:#f9f9f9}
        h3{font-size:14px;margin:20px 0 8px;border-bottom:2px solid #065f46;padding-bottom:4px;color:#065f46}
        @media print{button{display:none!important}}
      </style></head><body>
      <h1> ManingDrugStore — Sales Report</h1>
      <div class="sub">Period: ${period.charAt(0).toUpperCase()+period.slice(1)} | Generated: ${new Date().toLocaleString('en-PH')}</div>
      <div class="kpi-row">
        <div class="kpi"><div class="kpi-label">Total Transactions</div><div class="kpi-val">${num(summary.total_transactions)}</div></div>
        <div class="kpi"><div class="kpi-label">Total Revenue</div><div class="kpi-val">₱${Number(summary.total_revenue||0).toFixed(2)}</div></div>
        <div class="kpi"><div class="kpi-label">Total Discounts</div><div class="kpi-val">₱${Number(summary.total_discount||0).toFixed(2)}</div></div>
        <div class="kpi"><div class="kpi-label">Total COGS</div><div class="kpi-val">₱${Number(summary.total_cogs||0).toFixed(2)}</div></div>
        <div class="kpi"><div class="kpi-label">Net Income</div><div class="kpi-val">₱${Number(summary.total_net_income||0).toFixed(2)}</div></div>
        <div class="kpi"><div class="kpi-label">Avg Sale Value</div><div class="kpi-val">₱${Number(summary.avg_sale||0).toFixed(2)}</div></div>
      </div>
      <h3>Period Breakdown</h3>
      <table><thead><tr><th>Period</th><th class="r">Transactions</th><th class="r">Revenue</th><th class="r">Discounts</th><th class="r">COGS</th><th class="r">Net Income</th></tr></thead>
      <tbody>${periodRows}</tbody></table>
      <h3>Top Products</h3>
      <table><thead><tr><th>Product</th><th class="r">Units Sold</th><th class="r">Revenue</th><th class="r">COGS</th><th class="r">Gross Profit</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <button onclick="window.print()" style="padding:8px 20px;background:#065f46;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:13px"> Print</button>
      </body></html>`);
    w.document.close();
    setTimeout(() => w.print(), 400);
  };

  const printInventoryReport = () => {
    const rows = filteredInv.map((p,i) => `
      <tr>
        <td>${i+1}</td>
        <td>${p.name}</td>
        <td>${p.brand_name||'—'}</td>
        <td>${p.barcode}</td>
        <td>${p.category||'—'}</td>
        <td style="text-align:right">${p.stock_quantity}</td>
        <td style="text-align:right">₱${Number(p.price||0).toFixed(2)}</td>
        <td style="text-align:right">₱${Number(p.cost_price||0).toFixed(2)}</td>
        <td style="text-align:right">₱${Number(p.stock_value||0).toFixed(2)}</td>
        <td>${p.expiry_date ? new Date(p.expiry_date).toLocaleDateString('en-PH') : '—'}</td>
        <td>${p.stock_status}</td>
        <td>${p.expiry_status}</td>
      </tr>`).join('');

    const w = window.open('', '_blank');
    w.document.write(`
      <html><head><title>Inventory Report — ManingDrugStore</title>
      <style>
        *{box-sizing:border-box} body{font-family:sans-serif;font-size:11px;margin:20px;color:#111}
        h1{font-size:18px;margin:0} .sub{color:#666;font-size:11px;margin-bottom:12px}
        .kpi-row{display:flex;gap:10px;margin-bottom:16px;flex-wrap:wrap}
        .kpi{border:1px solid #ddd;border-radius:6px;padding:8px 12px;flex:1;min-width:120px}
        .kpi-label{font-size:10px;color:#666;text-transform:uppercase;font-weight:600}
        .kpi-val{font-size:16px;font-weight:800;margin-top:2px}
        table{width:100%;border-collapse:collapse}
        th{background:#065f46;color:#fff;padding:6px 8px;text-align:left;font-size:10px}
        td{padding:5px 8px;border-bottom:1px solid #eee;font-size:10px}
        tr:nth-child(even)td{background:#f9f9f9}
        @media print{button{display:none!important}}
      </style></head><body>
      <h1> ManingDrugStore — Inventory Report</h1>
      <div class="sub">Generated: ${new Date().toLocaleString('en-PH')} | ${filteredInv.length} products</div>
      <div class="kpi-row">
        <div class="kpi"><div class="kpi-label">Total Products</div><div class="kpi-val">${allProducts.length}</div></div>
        <div class="kpi"><div class="kpi-label">Stock Cost Value</div><div class="kpi-val">₱${invTotalValue.toFixed(2)}</div></div>
        <div class="kpi"><div class="kpi-label">Retail Value</div><div class="kpi-val">₱${invRetailValue.toFixed(2)}</div></div>
        <div class="kpi"><div class="kpi-label">Out of Stock</div><div class="kpi-val">${outOfStock}</div></div>
        <div class="kpi"><div class="kpi-label">Low Stock</div><div class="kpi-val">${lowStock}</div></div>
        <div class="kpi"><div class="kpi-label">Expiring Soon</div><div class="kpi-val">${expiring}</div></div>
      </div>
      <table><thead><tr>
        <th>#</th><th>Product</th><th>Brand</th><th>Barcode</th><th>Category</th>
        <th>Stock</th><th>Price</th><th>Cost</th><th>Stock Value</th>
        <th>Expiry</th><th>Stock Status</th><th>Expiry Status</th>
      </tr></thead><tbody>${rows}</tbody></table>
      <br><button onclick="window.print()" style="padding:7px 18px;background:#065f46;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:12px"> Print</button>
      </body></html>`);
    w.document.close();
    setTimeout(() => w.print(), 400);
  };

  // ── Tab button style ──────────────────────────────────────────────────────
  const tabBtn = (t) => ({
    padding: '7px 20px', borderRadius: 8, border: 'none', fontSize: 13, fontWeight: 600, cursor: 'pointer',
    background: tab === t ? C.primary : 'transparent',
    color:      tab === t ? '#fff'    : C.muted,
  });

  // ── Stock status / expiry badge color ─────────────────────────────────────
  const stockColor = s => {
    if (s === 'Out of Stock') return { bg:'#fee2e2', c:'#dc2626' };
    if (s === 'Low Stock')    return { bg:'#fef3c7', c:'#d97706' };
    return                           { bg:'#dcfce7', c:'#16a34a' };
  };
  const expiryColor = s => {
    if (s === 'Expired')       return { bg:'#fee2e2', c:'#dc2626' };
    if (s === 'Expiring Soon') return { bg:'#fef3c7', c:'#d97706' };
    return                            { bg:'#dcfce7', c:'#16a34a' };
  };

  // ─────────────────────────────────────────────────────────────────────────
  //  RENDER
  // ─────────────────────────────────────────────────────────────────────────
  return (
    <Layout>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
      <div style={{ maxWidth: 1300 }}>

        {/* ── Page Header ───────────────────────────────────────────────── */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 800, color: C.text, margin: 0 }}> Reports</h1>
            <p style={{ color: C.muted, fontSize: 13, marginTop: 4 }}>Analytics, sales summaries, inventory health, and audit trail</p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {/* Shortcut hints */}
        <div style={{ display:'flex', gap:10, marginBottom:'0.75rem', flexWrap:'wrap' }}>
          {[
            { key:'1', desc:'Sales' },
            { key:'2', desc:'Inventory' },
            { key:'3', desc:'Audit' },
            { key:'← →', desc:'Page' },
            { key:'Ctrl+P', desc:'Print' },
          ].map(sc => (
            <div key={sc.key} style={{ display:'flex', alignItems:'center', gap:3, fontSize:10, color:'#64748b' }}>
              <span style={{ background:'#374151', color:'#e5e7eb', padding:'1px 6px', borderRadius:3, fontWeight:700, border:'1px solid #4b5563', fontSize:9 }}>{sc.key}</span>
              <span>{sc.desc}</span>
            </div>
          ))}
        </div>

                {tab === 'sales' && (
              <button onClick={printSalesReport} style={{ padding:'8px 16px', background:C.primary, color:'#fff', border:'none', borderRadius:9, fontSize:13, fontWeight:600, cursor:'pointer' }}>
                 Print Sales Report
              </button>
            )}
            {tab === 'inventory' && (
              <button onClick={printInventoryReport} style={{ padding:'8px 16px', background:C.primary, color:'#fff', border:'none', borderRadius:9, fontSize:13, fontWeight:600, cursor:'pointer' }}>
                 Print Inventory Report
              </button>
            )}
          </div>
        </div>

        {/* ── Tab Bar + Shortcuts ───────────────────────────────────────── */}
        <div style={{ marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', gap: 4, background: C.light, padding: 4, borderRadius: 10, width: 'fit-content' }}>
            {[['sales','Sales'],['inventory','Inventory'],['audit','Audit Log']].map(([t,l]) => (
              <button key={t} onClick={() => setTab(t)} style={tabBtn(t)}>{l}</button>
            ))}
          </div>
          <div style={{ display:'flex', gap:10, marginTop: 6, flexWrap:'wrap' }}>
            {[
              { key:'1', desc:'Sales' },
              { key:'2', desc:'Inventory' },
              { key:'3', desc:'Audit' },
              { key:'← →', desc:'Page' },
              { key:'Ctrl+P', desc:'Print' },
            ].map(sc => (
              <div key={sc.key} style={{ display:'flex', alignItems:'center', gap:3, fontSize:10, color:'#64748b' }}>
                <span style={{ background:'#374151', color:'#e5e7eb', padding:'1px 6px', borderRadius:3, fontWeight:700, border:'1px solid #4b5563', fontSize:9 }}>{sc.key}</span>
                <span>{sc.desc}</span>
              </div>
            ))}
          </div>
        </div>

        {/* ════════════════════════════════════════════════════════════════
            TAB 1 — SALES REPORT
        ════════════════════════════════════════════════════════════════ */}
        {tab === 'sales' && (<>

          {/* Period selector */}
          <div style={{ background: C.card, borderRadius: 14, border: `1px solid ${C.border}`, padding: '1rem 1.25rem', marginBottom: '1.25rem', display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            {/* Period tabs */}
            <div style={{ display: 'flex', gap: 4, background: C.light, padding: 3, borderRadius: 8 }}>
              {['daily','weekly','monthly','yearly'].map(p => (
                <button key={p} onClick={() => setPeriod(p)}
                  style={{ padding:'5px 14px', borderRadius:7, border:'none', fontSize:12, fontWeight:600, cursor:'pointer',
                    background: period===p ? C.primary : 'transparent',
                    color:      period===p ? '#fff'    : C.muted,
                    textTransform:'capitalize' }}>
                  {p}
                </button>
              ))}
            </div>

            {/* Daily: date range */}
            {period === 'daily' && (<>
              <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:13 }}>
                <label style={{ color:C.muted, fontSize:12, fontWeight:600 }}>From</label>
                <input type="date" value={dateFrom} onChange={e=>setDateFrom(e.target.value)} style={INP} />
              </div>
              <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:13 }}>
                <label style={{ color:C.muted, fontSize:12, fontWeight:600 }}>To</label>
                <input type="date" value={dateTo} onChange={e=>setDateTo(e.target.value)} style={INP} />
              </div>
            </>)}

            {/* Monthly: year + month */}
            {period === 'monthly' && (<>
              <select value={year} onChange={e=>setYear(Number(e.target.value))} style={SEL}>
                {YEARS.map(y=><option key={y} value={y}>{y}</option>)}
              </select>
              <select value={month} onChange={e=>setMonth(Number(e.target.value))} style={SEL}>
                {MONTHS.map((m,i)=><option key={i+1} value={i+1}>{m}</option>)}
              </select>
            </>)}

            {/* Weekly / Yearly: year only */}
            {(period === 'weekly' || period === 'yearly') && (
              <select value={year} onChange={e=>setYear(Number(e.target.value))} style={SEL}>
                {YEARS.map(y=><option key={y} value={y}>{y}</option>)}
              </select>
            )}

            <button onClick={loadSales}
              style={{ padding:'7px 18px', background:C.primary, color:'#fff', border:'none', borderRadius:8, fontSize:13, fontWeight:600, cursor:'pointer' }}>
              Generate
            </button>
          </div>

          {loading ? <Spinner /> : !salesData ? null : (<>

            {/* KPI Cards */}
            <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))', gap:'0.85rem', marginBottom:'1.25rem' }}>
              <KPI label="Total Transactions" value={num(summary.total_transactions)} color={C.primary} />
              <KPI label="Total Revenue"      value={peso(summary.total_revenue)} color={C.accent} />
              <KPI label="Total Discounts"    value={peso(summary.total_discount)} color={C.warn} />
              <KPI label="Total COGS"         value={peso(summary.total_cogs)} color={C.info} />
              <KPI label="Net Income"         value={peso(summary.total_net_income)} color={C.primary2}
                sub={`Margin: ${summary.total_revenue > 0 ? ((summary.total_net_income/summary.total_revenue)*100).toFixed(1) : 0}%`} />
              <KPI label="Avg Sale Value"      value={peso(summary.avg_sale)} color={C.purple} />
            </div>

            {/* Revenue vs Net Income Chart */}
            <div style={{ display:'grid', gridTemplateColumns:'2fr 1fr', gap:'1rem', marginBottom:'1.25rem' }}>
              <SCard title="Revenue vs Net Income" subtitle={`${period.charAt(0).toUpperCase()+period.slice(1)} breakdown`}>
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart data={byPeriod} margin={{ top:4, right:10, left:0, bottom:0 }}>
                    <defs>
                      <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={C.accent} stopOpacity={0.25}/>
                        <stop offset="95%" stopColor={C.accent} stopOpacity={0}/>
                      </linearGradient>
                      <linearGradient id="netGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={C.primary} stopOpacity={0.25}/>
                        <stop offset="95%" stopColor={C.primary} stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
                    <XAxis dataKey="period_label" tick={{ fontSize:11, fill:C.muted }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize:11, fill:C.muted }} tickLine={false} axisLine={false} tickFormatter={v=>`₱${(v/1000).toFixed(0)}k`} />
                    <Tooltip content={<ChartTooltip />} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize:12 }} />
                    <Area type="monotone" dataKey="revenue"    name="Revenue"    stroke={C.accent}  fill="url(#revGrad)" strokeWidth={2} dot={false} />
                    <Area type="monotone" dataKey="net_income" name="Net Income" stroke={C.primary} fill="url(#netGrad)" strokeWidth={2} dot={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </SCard>

              {/* Transaction count bar */}
              <SCard title="Transactions per Period">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={byPeriod} margin={{ top:4, right:4, left:0, bottom:0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
                    <XAxis dataKey="period_label" tick={{ fontSize:10, fill:C.muted }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize:10, fill:C.muted }} tickLine={false} axisLine={false} />
                    <Tooltip content={<ChartTooltip isCurrency={false} />} />
                    <Bar dataKey="transactions" name="Transactions" fill={C.info} radius={[5,5,0,0]} />
                  </BarChart>
                </ResponsiveContainer>
              </SCard>
            </div>

            {/* Period Breakdown Table */}
            <SCard title="Period Breakdown" subtitle={`${byPeriod.length} periods`} noPad
              action={
                <span style={{ fontSize:12, color:C.muted }}>{num(summary.total_transactions)} total transactions</span>
              }>
              <div style={{ overflowX:'auto', overflowY:'auto', maxHeight:'60vh' }}>
                <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
                  <thead><tr>
                    <TH>Period</TH>
                    <TH right>Transactions</TH>
                    <TH right>Revenue</TH>
                    <TH right>Discounts</TH>
                    <TH right>Avg Sale</TH>
                    <TH right>COGS</TH>
                    <TH right>Net Income</TH>
                    <TH right>Margin %</TH>
                  </tr></thead>
                  <tbody>
                    {byPeriod.length === 0
                      ? <tr><td colSpan={8} style={{ padding:'2rem', textAlign:'center', color:C.muted }}>No data for this period</td></tr>
                      : byPeriod.map((r,i) => {
                          const margin = r.revenue > 0 ? ((r.net_income/r.revenue)*100).toFixed(1) : '0.0';
                          return (
                            <tr key={i} style={{ borderBottom:`1px solid ${C.border}`, background:i%2===0?'#fff':C.bg }}>
                              <TD bold>{r.period_label}</TD>
                              <TD right>{num(r.transactions)}</TD>
                              <TD right bold color={C.accent}>{peso(r.revenue)}</TD>
                              <TD right color={C.warn}>{peso(r.discounts)}</TD>
                              <TD right>{peso(r.avg_sale)}</TD>
                              <TD right color={C.info}>{peso(r.cogs)}</TD>
                              <TD right bold color={C.primary}>{peso(r.net_income)}</TD>
                              <TD right>
                                <Badge label={`${margin}%`}
                                  bg={margin >= 20 ? '#dcfce7' : margin >= 10 ? '#fef3c7' : '#fee2e2'}
                                  color={margin >= 20 ? '#16a34a' : margin >= 10 ? '#d97706' : '#dc2626'} />
                              </TD>
                            </tr>
                          );
                        })
                    }
                  </tbody>
                  {byPeriod.length > 0 && (
                    <tfoot>
                      <tr style={{ background:'#f0fdf4', borderTop:`2px solid ${C.primary}` }}>
                        <td style={{ padding:'9px 14px', fontWeight:800, color:C.primary }}>TOTAL</td>
                        <td style={{ padding:'9px 14px', textAlign:'right', fontWeight:700 }}>{num(summary.total_transactions)}</td>
                        <td style={{ padding:'9px 14px', textAlign:'right', fontWeight:800, color:C.accent }}>{peso(summary.total_revenue)}</td>
                        <td style={{ padding:'9px 14px', textAlign:'right', fontWeight:700, color:C.warn }}>{peso(summary.total_discount)}</td>
                        <td style={{ padding:'9px 14px', textAlign:'right', fontWeight:700 }}>{peso(summary.avg_sale)}</td>
                        <td style={{ padding:'9px 14px', textAlign:'right', fontWeight:700, color:C.info }}>{peso(summary.total_cogs)}</td>
                        <td style={{ padding:'9px 14px', textAlign:'right', fontWeight:800, color:C.primary }}>{peso(summary.total_net_income)}</td>
                        <td style={{ padding:'9px 14px', textAlign:'right', fontWeight:700 }}>
                          <Badge
                            label={`${summary.total_revenue > 0 ? ((summary.total_net_income/summary.total_revenue)*100).toFixed(1) : 0}%`}
                            bg="#dcfce7" color="#16a34a" />
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </SCard>

            {/* Top Products */}
            <div style={{ marginTop:'1rem' }}>
              <SCard title="Top Products" subtitle="By selected period" noPad
                action={
                  <div style={{ display:'flex', gap:4 }}>
                    {[['revenue','Revenue'],['units_sold','Units Sold'],['gross_profit','Gross Profit']].map(([k,l]) => (
                      <button key={k} onClick={()=>setTopSort(k)}
                        style={{ padding:'4px 12px', borderRadius:7, border:`1px solid ${topSort===k?C.primary:C.border}`, fontSize:12, cursor:'pointer', background:topSort===k?C.primary:'#fff', color:topSort===k?'#fff':C.muted, fontWeight:600 }}>
                        {l}
                      </button>
                    ))}
                  </div>
                }>
                <div style={{ overflowX:'auto', overflowY:'auto', maxHeight:'60vh' }}>
                  <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
                    <thead><tr>
                      <TH>#</TH><TH>Product</TH>
                      <TH right>Units Sold</TH>
                      <TH right>Revenue</TH>
                      <TH right>COGS</TH>
                      <TH right>Gross Profit</TH>
                      <TH right>Margin %</TH>
                    </tr></thead>
                    <tbody>
                      {topProducts.length === 0
                        ? <tr><td colSpan={7} style={{ padding:'2rem', textAlign:'center', color:C.muted }}>No data</td></tr>
                        : topProducts.map((p,i) => {
                            const margin = p.revenue > 0 && p.cogs > 0 ? ((p.gross_profit/p.revenue)*100).toFixed(1) : p.revenue > 0 ? '100.0' : '0.0';
                            return (
                              <tr key={i} style={{ borderBottom:`1px solid ${C.border}`, background:i%2===0?'#fff':C.bg }}>
                                <TD color={C.muted}>{i+1}</TD>
                                <TD bold>{p.product_name||p.name}</TD>
                                <TD right>{num(p.units_sold)}</TD>
                                <TD right bold color={C.accent}>{peso(p.revenue)}</TD>
                                <TD right color={C.info}>{peso(p.cogs)}</TD>
                                <TD right bold color={C.primary}>{peso(p.gross_profit)}</TD>
                                <TD right>
                                  <Badge label={`${margin}%`}
                                    bg={margin >= 20 ? '#dcfce7' : margin >= 10 ? '#fef3c7' : '#fee2e2'}
                                    color={margin >= 20 ? '#16a34a' : margin >= 10 ? '#d97706' : '#dc2626'} />
                                </TD>
                              </tr>
                            );
                          })
                      }
                    </tbody>
                  </table>
                </div>
              </SCard>
            </div>
          </>)}
        </>)}

        {/* ════════════════════════════════════════════════════════════════
            TAB 2 — INVENTORY REPORT
        ════════════════════════════════════════════════════════════════ */}
        {tab === 'inventory' && (<>

          {/* KPI summary */}
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))', gap:'0.85rem', marginBottom:'1.25rem' }}>
            <KPI label="Total Products"  value={allProducts.length}  color={C.primary} />
            <KPI label="Cost Value"       value={peso(invTotalValue)}  color={C.info} />
            <KPI label="Retail Value"     value={peso(invRetailValue)} color={C.accent} />
            <KPI label="Out of Stock"     value={outOfStock}  color={C.danger} />
            <KPI label="Low Stock"        value={lowStock}    color={C.warn} />
            <KPI label="Expiring Soon"    value={expiring}    color={C.warn} />
            <KPI label="Expired"          value={expired}     color={C.danger} />
          </div>

          {/* Filters */}
          <div style={{ display:'flex', gap:8, marginBottom:'1rem', flexWrap:'wrap', alignItems:'center' }}>
            <input placeholder=" Search product, brand, barcode..." value={invSearch}
              onChange={e=>{setInvSearch(e.target.value);setInvPage(1);}}
              style={{ ...INP, width:280 }} />
            <select value={invStock} onChange={e=>{setInvStock(e.target.value);setInvPage(1);}} style={SEL}>
              <option value="">All Stock Status</option>
              <option value="In Stock">In Stock</option>
              <option value="Low Stock">Low Stock</option>
              <option value="Out of Stock">Out of Stock</option>
            </select>
            <select value={invExpiry} onChange={e=>{setInvExpiry(e.target.value);setInvPage(1);}} style={SEL}>
              <option value="">All Expiry</option>
              <option value="OK">Valid</option>
              <option value="Expiring Soon">Expiring Soon</option>
              <option value="Expired">Expired</option>
            </select>
            {(invSearch||invStock||invExpiry) && (
              <button onClick={()=>{setInvSearch('');setInvStock('');setInvExpiry('');setInvPage(1);}}
                style={{ ...SEL, color:C.muted }}> Clear</button>
            )}
            <span style={{ fontSize:12, color:C.muted, marginLeft:'auto' }}>{filteredInv.length} results</span>
          </div>

          {invLoading ? <Spinner /> : (
            <SCard title="Inventory Snapshot" subtitle={`${filteredInv.length} active products`} noPad>
              <div style={{ overflowX:'auto', overflowY:'auto', maxHeight:'60vh' }}>
                <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13, minWidth:1000 }}>
                  <thead><tr>
                    <TH>#</TH><TH>Product</TH><TH>Brand</TH><TH>Category</TH>
                    <TH>Supplier</TH><TH>Unit</TH>
                    <TH right>Price</TH><TH right>Cost</TH>
                    <TH right>Margin</TH><TH right>Stock</TH>
                    <TH right>Stock Value</TH>
                    <TH>Expiry</TH><TH>Stock Status</TH><TH>Expiry Status</TH>
                  </tr></thead>
                  <tbody>
                    {invSlice.length === 0
                      ? <tr><td colSpan={14} style={{ padding:'2rem', textAlign:'center', color:C.muted }}>No products found</td></tr>
                      : invSlice.map((p,i) => {
                          const sc = stockColor(p.stock_status);
                          const ec = expiryColor(p.expiry_status);
                          const margin = p.price > 0 ? ((p.price-p.cost_price)/p.price*100).toFixed(1) : 0;
                          return (
                            <tr key={p.id} style={{ borderBottom:`1px solid ${C.border}`, background:i%2===0?'#fff':C.bg }}>
                              <TD color={C.muted}>{invStart+i+1}</TD>
                              <TD bold>{p.name}</TD>
                              <TD color={C.muted}>{p.brand_name||'—'}</TD>
                              <TD color={C.muted}>{p.category||'—'}</TD>
                              <TD color={C.muted}>{p.supplier||'—'}</TD>
                              <TD color={C.muted}>{p.unit}</TD>
                              <TD right bold color={C.primary}>{peso(p.price)}</TD>
                              <TD right color={C.muted}>{peso(p.cost_price)}</TD>
                              <TD right>
                                <Badge label={`${margin}%`}
                                  bg={margin>=20?'#dcfce7':margin>=10?'#fef3c7':'#fee2e2'}
                                  color={margin>=20?'#16a34a':margin>=10?'#d97706':'#dc2626'} />
                              </TD>
                              <TD right bold color={p.stock_quantity<=0?C.danger:p.stock_quantity<=p.low_stock_alert?C.warn:C.text}>
                                {p.stock_quantity}
                              </TD>
                              <TD right>{peso(p.stock_value)}</TD>
                              <TD color={p.expiry_status==='Expired'?C.danger:p.expiry_status==='Expiring Soon'?C.warn:C.muted}>
                                {p.expiry_date ? new Date(p.expiry_date).toLocaleDateString('en-PH') : '—'}
                              </TD>
                              <td style={{ padding:'9px 14px' }}><Badge label={p.stock_status} bg={sc.bg} color={sc.c} /></td>
                              <td style={{ padding:'9px 14px' }}><Badge label={p.expiry_status} bg={ec.bg} color={ec.c} /></td>
                            </tr>
                          );
                        })
                    }
                  </tbody>
                </table>
              </div>
              <div style={{ padding:'0.75rem 1.25rem', borderTop:`1px solid ${C.border}` }}>
                <Paginator page={invPage} total={filteredInv.length} perPage={INV_PER_PAGE} onChange={setInvPage} />
              </div>
            </SCard>
          )}
        </>)}

        {/* ════════════════════════════════════════════════════════════════
            TAB 3 — AUDIT LOG
        ════════════════════════════════════════════════════════════════ */}
        {tab === 'audit' && (<>

          {/* Audit Filters */}
          <div style={{ background:C.card, borderRadius:14, border:`1px solid ${C.border}`, padding:'1rem 1.25rem', marginBottom:'1.25rem', display:'flex', gap:10, flexWrap:'wrap', alignItems:'center' }}>
            <select value={auditAction} onChange={e=>{setAuditAction(e.target.value);setAuditPage(1);}} style={SEL}>
              <option value="">All Actions</option>
              {['CREATE','UPDATE','DELETE','SALE','SALE_VOID','STOCK_IN','STOCK_OUT','STOCK_ADJUSTMENT',
                'LOGIN','LOGOUT','LOGIN_FAILED','LOGIN_LOCKED','ARCHIVE','RESTORE','VOID'].map(a => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
            <select value={auditTable} onChange={e=>{setAuditTable(e.target.value);setAuditPage(1);}} style={SEL}>
              <option value="">All Tables</option>
              {['products','sales','sale_items','stock_movements','users','void_logs'].map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:12 }}>
              <label style={{ color:C.muted, fontWeight:600 }}>From</label>
              <input type="date" value={auditFrom} onChange={e=>{setAuditFrom(e.target.value);setAuditPage(1);}} style={INP} />
            </div>
            <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:12 }}>
              <label style={{ color:C.muted, fontWeight:600 }}>To</label>
              <input type="date" value={auditTo} onChange={e=>{setAuditTo(e.target.value);setAuditPage(1);}} style={INP} />
            </div>
            {(auditAction||auditTable||auditFrom||auditTo) && (
              <button onClick={()=>{setAuditAction('');setAuditTable('');setAuditFrom('');setAuditTo('');setAuditPage(1);}}
                style={{ ...SEL, color:C.muted }}> Clear</button>
            )}
            <span style={{ fontSize:12, color:C.muted, marginLeft:'auto' }}>{auditTotal} total records</span>
          </div>

          <SCard title="Audit Log" subtitle="All user actions tracked in the system" noPad>
            <div style={{ overflowX:'auto', overflowY:'auto', maxHeight:'60vh' }}>
              <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13, minWidth:850 }}>
                <thead style={{ position:'sticky', top:0, zIndex:2 }}><tr>
                  <TH>#</TH><TH>User</TH><TH>Action</TH><TH>Table</TH>
                  <TH>Record ID</TH><TH>Details</TH><TH>IP Address</TH><TH>Timestamp</TH>
                </tr></thead>
                <tbody>
                  {auditData.length === 0
                    ? <tr><td colSpan={8} style={{ padding:'2rem', textAlign:'center', color:C.muted }}>No audit records found</td></tr>
                    : auditData.map((a,i) => {
                        const ac = actionColor(a.action);
                        return (
                          <tr key={a.id} style={{ borderBottom:`1px solid ${C.border}`, background:i%2===0?'#fff':C.bg }}>
                            <TD color={C.muted}>{(auditPage-1)*AUDIT_PER_PAGE+i+1}</TD>
                            <TD bold>{a.user_name||'System'}</TD>
                            <td style={{ padding:'9px 14px' }}>
                              <Badge label={a.action} bg={ac.bg} color={ac.c} />
                            </td>
                            <TD mono color={C.info}>{a.table_name||'—'}</TD>
                            <TD right color={C.muted}>{a.record_id||'—'}</TD>
                            <td style={{ padding:'9px 14px', maxWidth:280, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', color:C.muted, fontSize:12 }}
                              title={a.details||''}>
                              {a.details||'—'}
                            </td>
                            <TD mono color={C.muted}>{a.ip_address||'—'}</TD>
                            <TD color={C.muted}>{fmtDT(a.created_at)}</TD>
                          </tr>
                        );
                      })
                  }
                </tbody>
              </table>
            </div>
            <div style={{ padding:'0.75rem 1.25rem', borderTop:`1px solid ${C.border}` }}>
              <Paginator page={auditPage} total={auditTotal} perPage={AUDIT_PER_PAGE} onChange={setAuditPage} />
            </div>
          </SCard>
        </>)}

      </div>
    </Layout>
  );
}