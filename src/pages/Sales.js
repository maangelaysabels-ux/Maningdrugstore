// pages/Sales.js — Upgraded with period filters, net income, print
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import api from '../utils/api';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';

const C = {
  primary:'#065f46', accent:'#10b981', warn:'#f59e0b', danger:'#ef4444',
  info:'#3b82f6', text:'#111827', muted:'#6b7280', border:'#e5e7eb',
  bg:'#f8fafc', card:'#ffffff', light:'#f3f4f6',
};

const peso = v => `₱${Number(v||0).toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const fmtDT = d => d ? new Date(d).toLocaleString('en-PH',{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}) : '—';

function SummaryCard({ label, value, color = C.primary, sub }) {
  return (
    <div style={{ background:C.card, borderRadius:14, padding:'0.9rem 1rem', border:`1px solid ${C.border}`, minWidth:0 }}>
      <div style={{ fontSize:10, color:C.muted, fontWeight:600, textTransform:'uppercase', letterSpacing:'0.05em' }}>{label}</div>
      <div style={{ fontSize:17, fontWeight:800, color:C.text, marginTop:1, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{value}</div>
      {sub && <div style={{ fontSize:10, color:C.muted, marginTop:1 }}>{sub}</div>}
    </div>
  );
}

export default function Sales() {
  const { isOwner } = useAuth();
  const [sales, setSales]       = useState([]);
  const [selected, setSelected] = useState(null);
  const [summary, setSummary]   = useState(null);

  // Filters
  const [period, setPeriod]   = useState('daily');
  const [dateFrom, setFrom]   = useState('');
  const [dateTo, setTo]       = useState('');
  const [year, setYear]       = useState(new Date().getFullYear());
  const [month, setMonth]     = useState(new Date().getMonth() + 1);
  const [search, setSearch]   = useState('');
  const [statusFilter, setStatus] = useState('');
  const [payFilter, setPay]   = useState('');

  const [page, setPage]       = useState(1);
  const [totalPages, setTotal]= useState(1);
  const [totalCount, setCount]= useState(0);
  const [loading, setLoading] = useState(false);

  const LIMIT = 15;
  const searchRef = useRef();

  // ── Keyboard Shortcuts ──
  useEffect(() => {
    const handleKey = e => {
      const isInput = ['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName);
      const anyModal = !!selected;

      // / or F1: focus search
      if ((e.key === '/' || e.key === 'F1') && !isInput && !anyModal) {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
        return;
      }
      // Esc: close modal / clear search
      if (e.key === 'Escape') {
        if (selected) { setSelected(null); return; }
        return;
      }
      // ← →: prev/next page
      if (e.key === 'ArrowLeft' && !isInput && !anyModal) {
        e.preventDefault();
        setPage(p => Math.max(1, p - 1));
        return;
      }
      if (e.key === 'ArrowRight' && !isInput && !anyModal) {
        e.preventDefault();
        setPage(p => Math.min(totalPages, p + 1));
        return;
      }
      // D/W/M/Y: switch period tabs
      if (!isInput && !anyModal) {
        if (e.key === 'd' || e.key === 'D') { setPeriod('daily');   setPage(1); return; }
        if (e.key === 'w' || e.key === 'W') { setPeriod('weekly');  setPage(1); return; }
        if (e.key === 'm' || e.key === 'M') { setPeriod('monthly'); setPage(1); return; }
        if (e.key === 'y' || e.key === 'Y') { setPeriod('yearly');  setPage(1); return; }
      }
      // P: print
      if ((e.key === 'p' || e.key === 'P') && (e.ctrlKey || e.metaKey) && !anyModal) {
        e.preventDefault();
        handlePrint();
        return;
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selected, totalPages, period]);

  const buildParams = () => {
    const p = { page, limit: LIMIT };
    if (search)      p.search = search;
    if (statusFilter)p.status = statusFilter;
    if (payFilter)   p.payment_method = payFilter;
    if (period === 'daily') {
      if (dateFrom)  p.date_from = dateFrom;
      if (dateTo)    p.date_to   = dateTo;
    } else if (period === 'monthly') {
      p.date_from = `${year}-${String(month).padStart(2,'0')}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      p.date_to   = `${year}-${String(month).padStart(2,'0')}-${lastDay}`;
    } else if (period === 'weekly') {
      // Get start of current week
      const now = new Date();
      const day = now.getDay() || 7;
      const mon = new Date(now); mon.setDate(now.getDate() - day + 1);
      const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
      p.date_from = mon.toISOString().slice(0,10);
      p.date_to   = sun.toISOString().slice(0,10);
    } else if (period === 'yearly') {
      p.date_from = `${year}-01-01`;
      p.date_to   = `${year}-12-31`;
    }
    return p;
  };

  const load = async () => {
    setLoading(true);
    try {
      const params = buildParams();
      const [salesRes, summaryRes] = await Promise.all([
        api.get('/sales', { params }),
        api.get('/reports/sales-summary', { params: {
          period,
          date_from: params.date_from,
          date_to:   params.date_to,
        }}).catch(() => null),
      ]);
      setSales(salesRes.data.sales);
      setTotal(salesRes.data.pages);
      setCount(salesRes.data.total);
      if (summaryRes) setSummary(summaryRes.data.summary);
    } catch (err) {
      toast.error('Failed to load sales');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [page, period, dateFrom, dateTo, year, month, search, statusFilter, payFilter]);

  const voidSale = async id => {
    if (!window.confirm('Void this sale? Stock will be restored.')) return;
    try {
      await api.patch(`/sales/${id}/void`);
      toast.success('Sale voided');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error voiding sale');
    }
  };

  const viewReceipt = async id => {
    try {
      const { data } = await api.get(`/sales/${id}`);
      setSelected(data);
    } catch {
      toast.error('Failed to load receipt');
    }
  };

  const handlePrint = () => {
    const w = window.open('', '_blank');
    const rows = sales.map(s => `
      <tr>
        <td>${s.receipt_no}</td>
        <td>${s.customer_name}</td>
        <td style="text-align:right">₱${Number(s.total_amount).toFixed(2)}</td>
        <td>${s.payment_method}</td>
        <td>${s.cashier_name||'—'}</td>
        <td>${new Date(s.created_at).toLocaleString()}</td>
        <td>${s.status}</td>
      </tr>`).join('');

    w.document.write(`
      <html><head><title>Sales Report — ManingDrugStore</title>
      <style>
        body { font-family: sans-serif; font-size: 12px; margin: 20px; }
        h1   { font-size: 16px; margin-bottom: 4px; }
        p    { color: #666; font-size: 11px; }
        table{ width:100%; border-collapse:collapse; margin-top:12px; }
        th,td{ border:1px solid #ddd; padding:6px 10px; text-align:left; }
        th   { background:#065f46; color:#fff; font-size:11px; }
        tr:nth-child(even){ background:#f9f9f9; }
        .summary { display:flex; gap:20px; margin:12px 0; }
        .sum-box { border:1px solid #ddd; border-radius:6px; padding:8px 14px; }
        .sum-label{ font-size:10px; color:#666; }
        .sum-val  { font-size:16px; font-weight:700; }
        @media print { button { display:none; } }
      </style></head><body>
      <h1> ManingDrugStore — Sales Report</h1>
      <p>Period: ${period} | Generated: ${new Date().toLocaleString()}</p>
      ${summary ? `
      <div class="summary">
        <div class="sum-box"><div class="sum-label">Total Transactions</div><div class="sum-val">${summary.total_transactions}</div></div>
        <div class="sum-box"><div class="sum-label">Total Revenue</div><div class="sum-val">₱${Number(summary.total_revenue||0).toFixed(2)}</div></div>
        <div class="sum-box"><div class="sum-label">Net Income</div><div class="sum-val">₱${Number(summary.total_net_income||0).toFixed(2)}</div></div>
        <div class="sum-box"><div class="sum-label">Avg Sale</div><div class="sum-val">₱${Number(summary.avg_sale||0).toFixed(2)}</div></div>
      </div>` : ''}
      <table>
        <thead><tr><th>Receipt</th><th>Customer</th><th>Total</th><th>Payment</th><th>Cashier</th><th>Date</th><th>Status</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <button onclick="window.print()" style="margin-top:12px;padding:8px 20px;background:#065f46;color:#fff;border:none;border-radius:6px;cursor:pointer"> Print</button>
      </body></html>
    `);
    w.document.close();
    setTimeout(() => w.print(), 500);
  };

  const inp = { padding:'8px 12px', border:`1px solid ${C.border}`, borderRadius:8, fontSize:13, outline:'none', background:C.card };
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 5 }, (_, i) => currentYear - i);
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  return (
    <Layout>
      <div style={{ width:'100%' }}>
        {/* Header */}
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'1.25rem' }}>
          <div>
            <h1 style={{ fontSize:22, fontWeight:800, color:C.text, margin:0 }}>Sales History</h1>
            <p style={{ color:C.muted, fontSize:13, marginTop:4 }}>Transactions overview and management</p>
          </div>
          <button onClick={handlePrint} style={{ padding:'9px 18px', background:C.primary, color:'#fff', border:'none', borderRadius:9, fontSize:13, fontWeight:600, cursor:'pointer', display:'flex', alignItems:'center', gap:6 }}>
             Print Report
          </button>
        </div>

        {/* Period tabs */}
        <div style={{ display:'flex', gap:4, marginBottom:'1rem', background:C.light, padding:4, borderRadius:10, width:'fit-content' }}>
          {['daily','weekly','monthly','yearly'].map(p => (
            <button key={p} onClick={() => { setPeriod(p); setPage(1); }}
              style={{ padding:'6px 18px', borderRadius:8, border:'none', fontSize:13, fontWeight:600,
                background: period===p ? C.primary : 'transparent',
                color: period===p ? '#fff' : C.muted, cursor:'pointer',
                textTransform:'capitalize' }}>
              {p}
            </button>
          ))}
        </div>

        {/* Shortcut hints */}
        <div style={{ display:'flex', gap:10, marginBottom:'0.5rem', flexWrap:'wrap' }}>
          {[
            { key:'/', desc:'Search' },
            { key:'D', desc:'Daily' },
            { key:'W', desc:'Weekly' },
            { key:'M', desc:'Monthly' },
            { key:'Y', desc:'Yearly' },
            { key:'← →', desc:'Page' },
            { key:'Esc', desc:'Close' },
          ].map(sc => (
            <div key={sc.key} style={{ display:'flex', alignItems:'center', gap:3, fontSize:10, color:C.muted }}>
              <span style={{ background:'#374151', color:'#e5e7eb', padding:'1px 6px', borderRadius:3, fontWeight:700, border:'1px solid #4b5563', fontSize:9 }}>{sc.key}</span>
              <span>{sc.desc}</span>
            </div>
          ))}
        </div>

        {/* Period-specific filters */}
        <div style={{ display:'flex', gap:10, marginBottom:'1rem', flexWrap:'wrap', alignItems:'center' }}>
          {period === 'daily' && <>
            <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:13 }}>
              <label style={{ color:C.muted }}>From:</label>
              <input type="date" value={dateFrom} onChange={e => { setFrom(e.target.value); setPage(1); }} style={inp} />
            </div>
            <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:13 }}>
              <label style={{ color:C.muted }}>To:</label>
              <input type="date" value={dateTo} onChange={e => { setTo(e.target.value); setPage(1); }} style={inp} />
            </div>
            <button onClick={() => { setFrom(''); setTo(''); setPage(1); }} style={{ ...inp, cursor:'pointer', color:C.muted }}>Clear</button>
          </>}

          {(period === 'monthly' || period === 'yearly') && (
            <select value={year} onChange={e => { setYear(e.target.value); setPage(1); }} style={inp}>
              {years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          )}
          {period === 'monthly' && (
            <select value={month} onChange={e => { setMonth(e.target.value); setPage(1); }} style={inp}>
              {months.map((m, i) => <option key={i+1} value={i+1}>{m}</option>)}
            </select>
          )}

          {/* Search & status */}
          <input value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search receipt, customer..." style={{ ...inp, width:200 }} />
          <select value={statusFilter} onChange={e => { setStatus(e.target.value); setPage(1); }} style={inp}>
            <option value="">All Status</option>
            <option value="completed">Completed</option>
            <option value="voided">Voided</option>
          </select>
          <select value={payFilter} onChange={e => { setPay(e.target.value); setPage(1); }} style={inp}>
            <option value="">All Payment</option>
            <option value="cash">Cash</option>
            <option value="gcash">GCash</option>
            <option value="card">Card</option>
          </select>
        </div>

        {/* Summary cards */}
        {summary && (
          <div style={{ display:'grid', gridTemplateColumns:'repeat(6,1fr)', gap:'0.75rem', marginBottom:'1.25rem' }}>
            <SummaryCard label="Transactions"   value={summary.total_transactions || 0} />
            <SummaryCard label="Revenue"        value={peso(summary.total_revenue)} color={C.primary} />
            <SummaryCard label="Total COGS"     value={peso(summary.total_cogs)} color={C.warn} />
            <SummaryCard label="Net Income"     value={peso(summary.total_net_income)} color={C.accent} />
            <SummaryCard label="Discounts"      value={peso(summary.total_discount)} color={C.danger} />
            <SummaryCard label="Avg Sale"       value={peso(summary.avg_sale)} color={C.info} />
          </div>
        )}

        {/* Sales Chart */}
        {sales.length > 0 && (() => {
          // Group sales by date for chart
          const grouped = {};
          sales.forEach(s => {
            const d = s.created_at ? new Date(s.created_at).toLocaleDateString('en-PH',{month:'short',day:'numeric'}) : '—';
            if (!grouped[d]) grouped[d] = { date: d, revenue: 0, transactions: 0 };
            grouped[d].revenue += Number(s.total_amount || 0);
            grouped[d].transactions += 1;
          });
          const chartData = Object.values(grouped).slice(-14); // last 14 data points
          return (
            <div style={{ background:C.card, borderRadius:14, border:`1px solid ${C.border}`, padding:'1.25rem', marginBottom:'1.25rem' }}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem' }}>
                <div>
                  <div style={{ fontSize:14, fontWeight:700, color:C.text }}>Sales Overview</div>
                  <div style={{ fontSize:11, color:C.muted, marginTop:2 }}>Revenue trend for current view</div>
                </div>
              </div>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={chartData} margin={{ top:4, right:16, left:0, bottom:4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize:11, fill:C.muted }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize:11, fill:C.muted }} axisLine={false} tickLine={false} tickFormatter={v => `₱${v>=1000?(v/1000).toFixed(1)+'k':v}`} />
                  <Tooltip
                    contentStyle={{ background:'#fff', border:`1px solid ${C.border}`, borderRadius:10, fontSize:12 }}
                    formatter={(v, n) => [n === 'revenue' ? `₱${Number(v).toLocaleString('en-PH',{minimumFractionDigits:2})}` : v, n === 'revenue' ? 'Revenue' : 'Transactions']}
                  />
                  <Bar dataKey="revenue" fill={C.primary} radius={[6,6,0,0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          );
        })()}

        {/* Sales table */}
        <div style={{ background:C.card, borderRadius:14, border:`1px solid ${C.border}`, overflow:'hidden' }}>
          <div style={{ overflowX:'auto', overflowY:'auto', maxHeight:'55vh' }}>
          <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13, minWidth:900 }}>
            <thead style={{ background:C.light, position:'sticky', top:0, zIndex:2 }}>
              <tr>
                {['No.','Receipt No.','Customer','Items','Total','Payment','Cashier','Date','Status',''].map(h => (
                  <th key={h} style={{ textAlign:'left', padding:'10px 14px', color:C.muted, fontWeight:600, fontSize:11, borderBottom:`1px solid ${C.border}`, textTransform:'uppercase', whiteSpace:'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading
                ? <tr><td colSpan={9} style={{ padding:'2rem', textAlign:'center', color:C.muted }}>Loading...</td></tr>
                : sales.length === 0
                  ? <tr><td colSpan={9} style={{ padding:'2rem', textAlign:'center', color:C.muted }}>No sales found</td></tr>
                  : sales.map((s, i) => (
                    <tr key={s.id} style={{ borderBottom:`1px solid ${C.light}`, opacity: s.status==='voided' ? 0.55 : 1, background: i%2===0?'#fff':C.bg }}>
                      <td style={{ padding:'10px 14px', color:C.muted, fontSize:11, fontWeight:600 }}>{(page-1)*LIMIT+i+1}</td>
                      <td style={{ padding:'10px 14px', fontWeight:700, color:C.primary, fontFamily:'monospace', fontSize:12 }}>{s.receipt_no}</td>
                      <td style={{ padding:'10px 14px' }}>{s.customer_name}</td>
                      <td style={{ padding:'10px 14px', color:C.muted }}>{s.item_count}</td>
                      <td style={{ padding:'10px 14px', fontWeight:700 }}>{peso(s.total_amount)}</td>
                      <td style={{ padding:'10px 14px', color:C.muted, textTransform:'capitalize' }}>{s.payment_method}</td>
                      <td style={{ padding:'10px 14px', color:C.muted }}>{s.cashier_name||'—'}</td>
                      <td style={{ padding:'10px 14px', color:C.muted, fontSize:12 }}>{fmtDT(s.created_at)}</td>
                      <td style={{ padding:'10px 14px' }}>
                        <span style={{ padding:'3px 10px', borderRadius:20, fontSize:11, fontWeight:700,
                          background: s.status==='voided' ? '#fee2e2' : '#dcfce7',
                          color:      s.status==='voided' ? C.danger  : '#16a34a' }}>
                          {s.status}
                        </span>
                      </td>
                      <td style={{ padding:'10px 14px' }}>
                        <div style={{ display:'flex', gap:4 }}>
                          <button onClick={() => viewReceipt(s.id)} style={{ padding:'4px 10px', border:`1px solid ${C.border}`, borderRadius:6, fontSize:11, cursor:'pointer', background:C.card }}>View</button>
                          {isOwner && s.status==='completed' && (
                            <button onClick={() => voidSale(s.id)} style={{ padding:'4px 10px', border:'1px solid #fca5a5', borderRadius:6, fontSize:11, cursor:'pointer', background:C.card, color:C.danger }}>Void</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
              }
            </tbody>
          </table>
          </div>

          {/* Pagination */}
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'1rem 1.25rem', borderTop:`1px solid ${C.light}` }}>
            <span style={{ fontSize:12, color:C.muted }}>{totalCount} total records</span>
            <div style={{ display:'flex', gap:4 }}>
              <button onClick={() => setPage(p => Math.max(1,p-1))} disabled={page===1}
                style={{ padding:'5px 12px', border:`1px solid ${C.border}`, borderRadius:7, fontSize:12, cursor: page===1?'not-allowed':'pointer', background: page===1?C.light:C.card, color:C.text }}>Prev</button>
              {Array.from({ length: Math.min(5,totalPages) }, (_,i) => {
                const p = totalPages<=5 ? i+1 : page<=3 ? i+1 : page>=totalPages-2 ? totalPages-4+i : page-2+i;
                return (
                  <button key={p} onClick={() => setPage(p)}
                    style={{ width:32, height:32, borderRadius:7, border:`1px solid ${p===page?C.primary:C.border}`, background:p===page?C.primary:C.card, color:p===page?'#fff':C.text, fontSize:13, cursor:'pointer', fontWeight:p===page?700:400 }}>{p}</button>
                );
              })}
              <button onClick={() => setPage(p => Math.min(totalPages,p+1))} disabled={page===totalPages}
                style={{ padding:'5px 12px', border:`1px solid ${C.border}`, borderRadius:7, fontSize:12, cursor: page===totalPages?'not-allowed':'pointer', background: page===totalPages?C.light:C.card, color:C.text }}>Next</button>
            </div>
          </div>
        </div>
      </div>

      {/* Receipt Modal */}
      {selected && (
        <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.5)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:999 }}
          onClick={e => e.target===e.currentTarget && setSelected(null)}>
          <div style={{ background:'#fff', borderRadius:16, padding:'1.75rem', width:420, maxHeight:'85vh', overflowY:'auto' }}>
            <div style={{ textAlign:'center', marginBottom:'1rem', fontFamily:'monospace' }}>
              <div style={{ fontSize:20, fontWeight:800 }}> ManingDrugStore</div>
              <div style={{ fontSize:11, color:C.muted }}>Official Receipt</div>
              <div style={{ fontWeight:700, marginTop:4, fontSize:15 }}>{selected.receipt_no}</div>
              <div style={{ fontSize:11, color:C.muted }}>{fmtDT(selected.created_at)}</div>
              <span style={{ padding:'3px 10px', borderRadius:20, fontSize:11, fontWeight:700, marginTop:4, display:'inline-block',
                background: selected.status==='voided'?'#fee2e2':'#dcfce7',
                color:      selected.status==='voided'?C.danger:'#16a34a' }}>
                {selected.status?.toUpperCase()}
              </span>
            </div>

            <div style={{ borderTop:'1px dashed #d1d5db', padding:'0.75rem 0', fontFamily:'monospace', fontSize:13 }}>
              <div style={{ color:C.muted, fontSize:11, marginBottom:8 }}>
                Customer: {selected.customer_name} | {selected.payment_method} | Cashier: {selected.cashier_name}
              </div>
              {selected.items?.map(item => (
                <div key={item.id} style={{ display:'flex', justifyContent:'space-between', marginBottom:4, padding:'4px 0', borderBottom:'1px dotted #f3f4f6' }}>
                  <div>
                    <div style={{ fontWeight:600 }}>{item.product_name}</div>
                    <div style={{ fontSize:11, color:C.muted }}>{item.quantity} × {peso(item.unit_price)}</div>
                  </div>
                  <span style={{ fontWeight:700 }}>{peso(item.subtotal)}</span>
                </div>
              ))}
            </div>

            <div style={{ fontFamily:'monospace', fontSize:13, marginTop:8 }}>
              {selected.discount > 0 && (
                <div style={{ display:'flex', justifyContent:'space-between', color:C.accent }}>
                  <span>Discount</span><span>-{peso(selected.discount)}</span>
                </div>
              )}
              <div style={{ display:'flex', justifyContent:'space-between', fontWeight:800, fontSize:18, marginTop:6, color:C.primary }}>
                <span>TOTAL</span><span>{peso(selected.total_amount)}</span>
              </div>
              <div style={{ display:'flex', justifyContent:'space-between', color:C.muted, marginTop:4 }}>
                <span>Amount Paid</span><span>{peso(selected.amount_paid)}</span>
              </div>
              <div style={{ display:'flex', justifyContent:'space-between', color:'#16a34a', fontWeight:700 }}>
                <span>Change</span><span>{peso(selected.change_amount)}</span>
              </div>
            </div>

            <div style={{ display:'flex', gap:10, marginTop:'1.25rem' }}>
              <button onClick={() => window.print()} style={{ flex:1, padding:'10px', background:C.primary, color:'#fff', border:'none', borderRadius:9, fontSize:13, fontWeight:700, cursor:'pointer' }}> Print</button>
              <button onClick={() => setSelected(null)} style={{ flex:1, padding:'10px', border:`1px solid ${C.border}`, borderRadius:9, fontSize:13, cursor:'pointer', background:'#fff' }}>Close</button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}