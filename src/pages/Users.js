// pages/Users.js — Upgraded with session logs, login attempts, full validation
import { useState, useEffect, useRef } from 'react';
import api from '../utils/api';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';

const C = {
  primary:'#065f46', accent:'#10b981', warn:'#f59e0b', danger:'#ef4444',
  info:'#3b82f6', text:'#111827', muted:'#6b7280', border:'#e5e7eb',
  bg:'#f8fafc', card:'#ffffff', light:'#f3f4f6',
};

const emptyForm = { name:'', email:'', password:'', role:'employee', is_active:1, phone:'', address:'', gender:'', birth_date:'' };

const inp = { width:'100%', padding:'9px 12px', border:`1.5px solid ${C.border}`, borderRadius:8, fontSize:13, boxSizing:'border-box', outline:'none', fontFamily:'inherit', background:'#fff' };
const lbl = { display:'block', fontSize:11, fontWeight:600, color:C.muted, marginBottom:4, textTransform:'uppercase', letterSpacing:'0.05em' };

function calcAge(birth_date) {
  if (!birth_date) return '—';
  const today = new Date(), dob = new Date(birth_date);
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m===0 && today.getDate()<dob.getDate())) age--;
  return age;
}

const fmtDT = d => d ? new Date(d).toLocaleString('en-PH',{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}) : '—';

export default function Users() {
  const { user: currentUser } = useAuth();
  const [users, setUsers]         = useState([]);
  const [tab, setTab]             = useState('users'); // users | sessions | attempts | audit | activity
  const [search, setSearch]       = useState('');
  const [roleFilter, setRoleFilter]= useState('');
  const [modal, setModal]         = useState(null);
  const [form, setForm]           = useState(emptyForm);
  const [formErrors, setFormErrors]= useState({});
  const [editId, setEditId]       = useState(null);
  const [viewUser, setViewUser]   = useState(null);
  const [loading, setLoading]     = useState(false);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview]= useState(null);

  // Session logs
  const [sessions, setSessions]   = useState([]);
  const [sessionPage, setSessionPage]= useState(1);
  const [sessionTotal, setSessionTotal]= useState(0);
  const [sessionPages, setSessionPages]= useState(1);
  const [sessionFilter, setSessionFilter]= useState('');

  // Login attempts
  const [attempts, setAttempts]   = useState([]);
  const [attemptPage, setAttemptPage]= useState(1);
  const [attemptTotal, setAttemptTotal]= useState(0);
  const [attemptPages, setAttemptPages]= useState(1);

  const fileRef = useRef();

  // Audit log state
  const [auditLogs, setAuditLogs]       = useState([]);
  const [auditPage, setAuditPage]       = useState(1);
  const [auditTotal, setAuditTotal]     = useState(0);
  const [auditPages, setAuditPages]     = useState(1);
  const [auditFilter, setAuditFilter]   = useState('');
  const AUDIT_PER_PAGE = 15;

  // Activity log (inventory actions per user)
  const [activity, setActivity]         = useState([]);
  const [activityPage, setActivityPage] = useState(1);
  const [activityTotal, setActivityTotal] = useState(0);
  const [activityPages, setActivityPages] = useState(1);
  const [activityUser, setActivityUser] = useState('');  // filter by user
  const [activityAction, setActivityAction] = useState(''); // filter by action type

  const loadUsers = async () => {
    try {
      const { data } = await api.get('/users');
      setUsers(data);
    } catch { toast.error('Failed to load users'); }
  };

  const loadSessions = async () => {
    try {
      const params = { page:sessionPage, limit:20 };
      if (sessionFilter) params.event_type = sessionFilter;
      const { data } = await api.get('/auth/session-logs', { params });
      setSessions(data.logs); setSessionTotal(data.total); setSessionPages(data.pages);
    } catch {}
  };

  const loadAttempts = async () => {
    try {
      const { data } = await api.get('/auth/login-attempts', { params:{ page:attemptPage, limit:20 }});
      setAttempts(data.attempts); setAttemptTotal(data.total); setAttemptPages(data.pages);
    } catch {}
  };

  useEffect(() => { loadUsers(); }, []);
  useEffect(() => { if (tab==='sessions') loadSessions(); }, [tab, sessionPage, sessionFilter]);
  useEffect(() => { if (tab==='attempts') loadAttempts(); }, [tab, attemptPage]);

  const loadAudit = async () => {
    try {
      const { data } = await api.get('/audit', { params: { page: auditPage, limit: AUDIT_PER_PAGE, search: auditFilter } });
      setAuditLogs(data.logs || data || []);
      setAuditTotal(data.total || (data.logs || data || []).length);
      setAuditPages(data.pages || Math.ceil((data.total || (data.logs || data || []).length) / AUDIT_PER_PAGE));
    } catch { setAuditLogs([]); }
  };

  const loadActivity = async () => {
    try {
      const params = { page: activityPage, limit: 20 };
      if (activityUser)   params.user_name  = activityUser;
      if (activityAction) params.action     = activityAction;
      const { data } = await api.get('/reports/audit', { params });
      setActivity(data.logs || data || []);
      setActivityTotal(data.total || 0);
      setActivityPages(data.pages || 1);
    } catch { setActivity([]); }
  };

  useEffect(() => { if (tab==='audit')    loadAudit();    }, [tab, auditPage, auditFilter]);
  useEffect(() => { if (tab==='activity') loadActivity(); }, [tab, activityPage, activityUser, activityAction]);

  // ── Keyboard Shortcuts ──
  useEffect(() => {
    const handleKey = e => {
      const isInput = ['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName);
      const anyModal = modal !== null;

      if (e.key === 'Escape') {
        if (anyModal) { setModal(null); return; }
        return;
      }
      // N: add user
      if ((e.key === 'n' || e.key === 'N') && !isInput && !anyModal && tab === 'users') {
        e.preventDefault(); openAdd(); return;
      }
      // 1/2/3/4: switch tabs
      if (!isInput && !anyModal) {
        if (e.key === '1') { setTab('users');    return; }
        if (e.key === '2') { setTab('sessions'); return; }
        if (e.key === '3') { setTab('attempts'); return; }
        if (e.key === '4') { setTab('audit');    return; }
        if (e.key === '5') { setTab('activity'); return; }
      }
      // ← →: prev/next page in current tab
      if (e.key === 'ArrowLeft' && !isInput && !anyModal) {
        e.preventDefault();
        if (tab === 'sessions') setSessionPage(p => Math.max(1, p - 1));
        if (tab === 'attempts') setAttemptPage(p => Math.max(1, p - 1));
        if (tab === 'audit')    setAuditPage(p => Math.max(1, p - 1));
        if (tab === 'activity') setActivityPage(p => Math.max(1, p - 1));
        return;
      }
      if (e.key === 'ArrowRight' && !isInput && !anyModal) {
        e.preventDefault();
        if (tab === 'sessions') setSessionPage(p => Math.min(sessionPages, p + 1));
        if (tab === 'attempts') setAttemptPage(p => Math.min(attemptPages, p + 1));
        if (tab === 'audit')    setAuditPage(p => Math.min(auditPages, p + 1));
        if (tab === 'activity') setActivityPage(p => Math.min(activityPages, p + 1));
        return;
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [modal, tab, sessionPages, attemptPages, auditPages]);

  const actionColor = a => {
    if (!a) return C.muted;
    if (a.includes('DELETE') || a.includes('VOID')) return C.danger;
    if (a.includes('CREATE') || a.includes('ADD') || a.includes('IN')) return C.accent;
    if (a.includes('UPDATE') || a.includes('EDIT')) return C.info;
    if (a.includes('LOGIN')) return C.primary;
    return C.warn;
  };

  const filtered = users.filter(u => {
    const matchSearch = u.name.toLowerCase().includes(search.toLowerCase()) ||
                        u.email.toLowerCase().includes(search.toLowerCase());
    const matchRole = !roleFilter || u.role === roleFilter;
    return matchSearch && matchRole;
  });

  const openAdd = () => { setEditId(null); setForm({...emptyForm}); setImageFile(null); setImagePreview(null); setFormErrors({}); setModal('add'); };
  const openEdit = u => {
    setForm({ name:u.name||'', email:u.email||'', password:'', role:u.role||'employee', is_active:u.is_active??1,
               phone:u.phone||'', address:u.address||'', gender:u.gender||'', birth_date:u.birth_date?u.birth_date.split('T')[0]:'' });
    setImageFile(null); setImagePreview(u.profile_picture?`/uploads/${u.profile_picture}`:null);
    setEditId(u.id); setFormErrors({}); setModal('edit');
  };
  const openView = u => { setViewUser(u); setModal('view'); };

  const validate = () => {
    const errs = {};
    if (!form.name.trim())  errs.name  = 'Name is required';
    if (!form.email.trim()) errs.email = 'Email is required';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errs.email = 'Invalid email format';
    if (!editId && !form.password) errs.password = 'Password is required for new users';
    if (form.password && form.password.length < 6) errs.password = 'Password must be at least 6 characters';
    if (form.phone && !/^[\d\s\-+()]{7,20}$/.test(form.phone)) errs.phone = 'Invalid phone number';
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setLoading(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k,v]) => { if (v !== '' && v !== null) fd.append(k, v); });
      if (imageFile) fd.append('profile_picture', imageFile);
      if (editId) {
        await api.put(`/users/${editId}`, fd, { headers:{ 'Content-Type':'multipart/form-data' }});
        toast.success('User updated!');
      } else {
        await api.post('/users', fd, { headers:{ 'Content-Type':'multipart/form-data' }});
        toast.success('User created!');
      }
      setModal(null); loadUsers();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Save failed');
    } finally { setLoading(false); }
  };

  const handleDeactivate = async id => {
    if (id === currentUser?.id) { toast.error("Cannot deactivate your own account"); return; }
    if (!window.confirm('Deactivate this user?')) return;
    try {
      await api.delete(`/users/${id}`);
      toast.success('User deactivated'); loadUsers();
    } catch (err) { toast.error(err.response?.data?.message || 'Error'); }
  };

  const f = k => e => setForm(p => ({...p,[k]:e.target.value}));

  const eventColor = ev => ({
    login:'#16a34a', logout:'#6b7280', token_refresh:'#3b82f6',
    login_failed:'#ef4444', locked:'#dc2626',
  }[ev] || '#6b7280');

  const overlay  = { position:'fixed', inset:0, background:'rgba(0,0,0,0.45)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:999, padding:'1rem' };
  const modalBox = (w=640) => ({ background:'#fff', borderRadius:18, width:'100%', maxWidth:w, maxHeight:'92vh', display:'flex', flexDirection:'column', boxShadow:'0 25px 60px rgba(0,0,0,0.2)' });
  const modalHead = { padding:'1.25rem 1.5rem', borderBottom:`1px solid ${C.border}`, display:'flex', justifyContent:'space-between', alignItems:'center', flexShrink:0 };
  const modalBody = { padding:'1.5rem', overflowY:'auto', flex:1 };
  const closeBtn  = { background:C.light, border:'none', borderRadius:'50%', width:30, height:30, cursor:'pointer', fontSize:14, color:C.muted };
  const ErrMsg = ({ msg }) => msg ? <div style={{ fontSize:11, color:C.danger, marginTop:4 }}> {msg}</div> : null;

  return (
    <Layout>
      <div style={{ width:'100%' }}>
        {/* Header */}
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'1.25rem' }}>
          <div>
            <h1 style={{ fontSize:22, fontWeight:800, color:C.text, margin:0 }}>Users & Security</h1>
            <p style={{ color:C.muted, fontSize:13, marginTop:4 }}>{users.length} registered users</p>
          </div>
          {tab==='users' && (
            <button onClick={openAdd} style={{ padding:'9px 18px', background:C.primary, color:'#fff', border:'none', borderRadius:9, fontSize:13, fontWeight:700, cursor:'pointer' }}>
              + Add User
            </button>
          )}
        </div>

        {/* Tab bar */}
        <div style={{ display:'flex', gap:4, marginBottom:'1rem', background:C.light, padding:4, borderRadius:10, width:'fit-content' }}>
          {[['users','Users'],['sessions','Sessions'],['attempts','Login Attempts'],['audit','Audit'],['activity','Activity Log']].map(([t,l]) => (
            <button key={t} onClick={()=>setTab(t)}
              style={{ padding:'6px 18px', borderRadius:8, border:'none', fontSize:13, fontWeight:600,
                background:tab===t?C.primary:'transparent',
                color:tab===t?'#fff':C.muted, cursor:'pointer' }}>
              {l}
            </button>
          ))}
        </div>

        {/* Shortcut hints */}
        <div style={{ display:'flex', gap:10, marginBottom:'0.75rem', flexWrap:'wrap' }}>
          {[
            { key:'1', desc:'Users' },
            { key:'2', desc:'Sessions' },
            { key:'3', desc:'Attempts' },
            { key:'4', desc:'Audit' },
            { key:'5', desc:'Activity' },
            { key:'N', desc:'Add User' },
            { key:'← →', desc:'Page' },
            { key:'Esc', desc:'Close' },
          ].map(sc => (
            <div key={sc.key} style={{ display:'flex', alignItems:'center', gap:3, fontSize:10, color:C.muted }}>
              <span style={{ background:'#374151', color:'#e5e7eb', padding:'1px 6px', borderRadius:3, fontWeight:700, border:'1px solid #4b5563', fontSize:9 }}>{sc.key}</span>
              <span>{sc.desc}</span>
            </div>
          ))}
        </div>

        {/* ── USERS TAB ── */}
        {tab==='users' && (<>
          <div style={{ display:'flex', gap:8, marginBottom:'1rem', flexWrap:'wrap' }}>
            <input placeholder=" Search name or email..." value={search} onChange={e=>setSearch(e.target.value)}
              style={{ padding:'8px 14px', border:`1px solid ${C.border}`, borderRadius:8, fontSize:13, outline:'none', width:260 }} />
            <select value={roleFilter} onChange={e=>setRoleFilter(e.target.value)}
              style={{ padding:'8px 12px', border:`1px solid ${C.border}`, borderRadius:8, fontSize:13, outline:'none' }}>
              <option value="">All Roles</option>
              <option value="owner">Owner</option>
              <option value="employee">Employee</option>
            </select>
          </div>

          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(320px,1fr))', gap:'1rem' }}>
            {filtered.map(u => (
              <div key={u.id} style={{ background:C.card, borderRadius:14, border:`1px solid ${C.border}`, padding:'1.25rem', display:'flex', gap:14, boxShadow:'0 1px 4px rgba(0,0,0,0.04)' }}>
                {u.profile_picture
                  ? <img src={`/uploads/${u.profile_picture}`} alt={u.name} style={{ width:56, height:56, borderRadius:'50%', objectFit:'cover', flexShrink:0 }} />
                  : <div style={{ width:56, height:56, borderRadius:'50%', background:C.primary, color:'#fff', display:'flex', alignItems:'center', justifyContent:'center', fontSize:22, fontWeight:700, flexShrink:0 }}>
                      {u.name[0]?.toUpperCase()}
                    </div>
                }
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start' }}>
                    <div style={{ fontWeight:700, fontSize:15, color:C.text }}>{u.name}</div>
                    <span style={{ padding:'2px 9px', borderRadius:20, fontSize:11, fontWeight:700,
                      background: u.role==='owner'?'#fef9c3':'#f0fdf4',
                      color:      u.role==='owner'?'#92400e':'#065f46' }}>
                      {u.role==='owner'?' Owner':' Employee'}
                    </span>
                  </div>
                  <div style={{ fontSize:12, color:C.muted, marginTop:2 }}>{u.email}</div>
                  <div style={{ fontSize:12, color:C.muted }}>{u.phone||'—'} · Age: {calcAge(u.birth_date)}</div>
                  <div style={{ display:'flex', gap:6, marginTop:'0.75rem', alignItems:'center' }}>
                    <span style={{ padding:'2px 8px', borderRadius:20, fontSize:10, fontWeight:700,
                      background:u.is_active?'#dcfce7':'#fee2e2', color:u.is_active?'#16a34a':'#dc2626' }}>
                      {u.is_active?'Active':'Inactive'}
                    </span>
                    <span style={{ fontSize:11, color:C.muted }}>Last login: {u.last_login?fmtDT(u.last_login):'Never'}</span>
                  </div>
                  <div style={{ display:'flex', gap:6, marginTop:'0.75rem' }}>
                    <button onClick={()=>openView(u)} style={{ padding:'4px 10px', border:`1px solid ${C.border}`, borderRadius:6, fontSize:11, cursor:'pointer', background:'#fff' }}>View</button>
                    <button onClick={()=>openEdit(u)} style={{ padding:'4px 10px', border:`1px solid ${C.info}`, borderRadius:6, fontSize:11, cursor:'pointer', background:'#fff', color:C.info, fontWeight:600 }}>Edit</button>
                    {u.id !== currentUser?.id && u.is_active===1 && (
                      <button onClick={()=>handleDeactivate(u.id)} style={{ padding:'4px 10px', border:`1px solid ${C.danger}`, borderRadius:6, fontSize:11, cursor:'pointer', background:'#fff', color:C.danger }}>Deactivate</button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>)}

        {/* ── SESSION LOGS TAB ── */}
        {tab==='sessions' && (<>
          <div style={{ display:'flex', gap:8, marginBottom:'1rem' }}>
            <select value={sessionFilter} onChange={e=>{setSessionFilter(e.target.value);setSessionPage(1);}}
              style={{ padding:'8px 12px', border:`1px solid ${C.border}`, borderRadius:8, fontSize:13, outline:'none' }}>
              <option value="">All Events</option>
              <option value="login">Login</option>
              <option value="logout">Logout</option>
              <option value="login_failed">Login Failed</option>
              <option value="locked">Locked</option>
              <option value="token_refresh">Token Refresh</option>
            </select>
            <span style={{ fontSize:12, color:C.muted, alignSelf:'center' }}>{sessionTotal} total records</span>
          </div>
          <div style={{ background:C.card, borderRadius:14, border:`1px solid ${C.border}`, overflow:'hidden' }}>
            <div style={{ overflowX:'auto', overflowY:'auto', maxHeight:'60vh' }}>
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13, minWidth:700 }}>
              <thead style={{ background:C.light, position:'sticky', top:0, zIndex:2 }}>
                <tr>
                  {['#','User','Event','IP Address','Device/Browser','Time'].map(h => (
                    <th key={h} style={{ padding:'10px 14px', textAlign:'left', color:C.muted, fontWeight:600, fontSize:11, borderBottom:`1px solid ${C.border}`, textTransform:'uppercase', whiteSpace:'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sessions.length===0
                  ? <tr><td colSpan={6} style={{ padding:'2rem', textAlign:'center', color:C.muted }}>No session logs</td></tr>
                  : sessions.map((s,i) => (
                    <tr key={s.id} style={{ borderBottom:`1px solid ${C.light}`, background:i%2===0?'#fff':C.bg }}>
                      <td style={{ padding:'10px 14px', color:C.muted, fontSize:11 }}>{(sessionPage-1)*20+i+1}</td>
                      <td style={{ padding:'10px 14px', fontWeight:600 }}>{s.user_name||s.email||'—'}</td>
                      <td style={{ padding:'10px 14px' }}>
                        <span style={{ padding:'3px 10px', borderRadius:20, fontSize:11, fontWeight:700,
                          background:eventColor(s.event_type)+'18', color:eventColor(s.event_type) }}>
                          {s.event_type.replace('_',' ').toUpperCase()}
                        </span>
                      </td>
                      <td style={{ padding:'10px 14px', fontFamily:'monospace', fontSize:11, color:C.muted }}>{s.ip_address||'—'}</td>
                      <td style={{ padding:'10px 14px', color:C.muted, fontSize:11, maxWidth:200, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                        {s.user_agent ? s.user_agent.substring(0,50)+'...' : '—'}
                      </td>
                      <td style={{ padding:'10px 14px', color:C.muted, fontSize:11, whiteSpace:'nowrap' }}>{fmtDT(s.created_at)}</td>
                    </tr>
                  ))
                }
              </tbody>
            </table>
            </div>
            <div style={{ display:'flex', justifyContent:'space-between', padding:'0.75rem 1.25rem', borderTop:`1px solid ${C.light}` }}>
              <span style={{ fontSize:12, color:C.muted }}>{sessionTotal} records</span>
              <div style={{ display:'flex', gap:4 }}>
                {Array.from({length:Math.min(5,sessionPages)},(_,i)=>{
                  const p=sessionPages<=5?i+1:sessionPage<=3?i+1:sessionPage>=sessionPages-2?sessionPages-4+i:sessionPage-2+i;
                  return <button key={p} onClick={()=>setSessionPage(p)}
                    style={{ width:30,height:30,borderRadius:6,border:`1px solid ${p===sessionPage?C.primary:C.border}`,background:p===sessionPage?C.primary:'#fff',color:p===sessionPage?'#fff':C.text,fontSize:12,cursor:'pointer' }}>{p}</button>;
                })}
              </div>
            </div>
          </div>
        </>)}

        {/* ── LOGIN ATTEMPTS TAB ── */}
        {tab==='attempts' && (<>
          <div style={{ marginBottom:'1rem' }}>
            <span style={{ fontSize:12, color:C.muted }}>{attemptTotal} total attempts</span>
          </div>
          <div style={{ background:C.card, borderRadius:14, border:`1px solid ${C.border}`, overflow:'hidden' }}>
            <div style={{ overflowX:'auto', overflowY:'auto', maxHeight:'60vh' }}>
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13, minWidth:700 }}>
              <thead style={{ background:C.light, position:'sticky', top:0, zIndex:2 }}>
                <tr>
                  {['#','Email','IP Address','Result','Browser/Device','Time'].map(h => (
                    <th key={h} style={{ padding:'10px 14px', textAlign:'left', color:C.muted, fontWeight:600, fontSize:11, borderBottom:`1px solid ${C.border}`, textTransform:'uppercase', whiteSpace:'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {attempts.length===0
                  ? <tr><td colSpan={6} style={{ padding:'2rem', textAlign:'center', color:C.muted }}>No login attempts</td></tr>
                  : attempts.map((a,i) => (
                    <tr key={a.id} style={{ borderBottom:`1px solid ${C.light}`, background:a.success?i%2===0?'#fff':C.bg:'#fff5f5' }}>
                      <td style={{ padding:'10px 14px', color:C.muted, fontSize:11 }}>{(attemptPage-1)*20+i+1}</td>
                      <td style={{ padding:'10px 14px', fontFamily:'monospace', fontSize:12 }}>{a.email}</td>
                      <td style={{ padding:'10px 14px', fontFamily:'monospace', fontSize:11, color:C.muted }}>{a.ip_address||'—'}</td>
                      <td style={{ padding:'10px 14px' }}>
                        <span style={{ padding:'3px 10px', borderRadius:20, fontSize:11, fontWeight:700,
                          background:a.success?'#dcfce7':'#fee2e2',
                          color:a.success?'#16a34a':'#dc2626' }}>
                          {a.success?' Success':' Failed'}
                        </span>
                      </td>
                      <td style={{ padding:'10px 14px', color:C.muted, fontSize:11, maxWidth:200, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                        {a.user_agent ? a.user_agent.substring(0,50) : '—'}
                      </td>
                      <td style={{ padding:'10px 14px', color:C.muted, fontSize:11, whiteSpace:'nowrap' }}>{fmtDT(a.attempted_at)}</td>
                    </tr>
                  ))
                }
              </tbody>
            </table>
            </div>
            <div style={{ display:'flex', justifyContent:'space-between', padding:'0.75rem 1.25rem', borderTop:`1px solid ${C.light}` }}>
              <span style={{ fontSize:12, color:C.muted }}>{attemptTotal} records</span>
              <div style={{ display:'flex', gap:4 }}>
                {Array.from({length:Math.min(5,attemptPages)},(_,i)=>{
                  const p=attemptPages<=5?i+1:attemptPage<=3?i+1:attemptPage>=attemptPages-2?attemptPages-4+i:attemptPage-2+i;
                  return <button key={p} onClick={()=>setAttemptPage(p)}
                    style={{ width:30,height:30,borderRadius:6,border:`1px solid ${p===attemptPage?C.primary:C.border}`,background:p===attemptPage?C.primary:'#fff',color:p===attemptPage?'#fff':C.text,fontSize:12,cursor:'pointer' }}>{p}</button>;
                })}
              </div>
            </div>
          </div>
        </>)}

        {/* ── AUDIT & SECURITY TAB ── */}
        {tab==='audit' && (
          <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
            <div style={{ background:C.card, borderRadius:14, border:`1px solid ${C.border}`, overflow:'hidden' }}>
              <div style={{ padding:'1rem 1.5rem', borderBottom:`1px solid ${C.border}`, display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                <div>
                  <div style={{ fontSize:14, fontWeight:700, color:C.text }}>Audit Log</div>
                  <div style={{ fontSize:11, color:C.muted, marginTop:2 }}>All user actions and system changes</div>
                </div>
                <input value={auditFilter} onChange={e=>{ setAuditFilter(e.target.value); setAuditPage(1); }}
                  placeholder="Filter by action, user, table..."
                  style={{ padding:'6px 12px', border:`1px solid ${C.border}`, borderRadius:8, fontSize:12, outline:'none', width:240 }} />
              </div>
              <div style={{ overflowX:'auto', overflowY:'auto', maxHeight:'60vh' }}>
                <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13, minWidth:700 }}>
                  <thead style={{ position:'sticky', top:0, zIndex:2, background:C.light }}>
                    <tr>
                      {['#','User','Action','Table','Record','Details','Time'].map(h => (
                        <th key={h} style={{ padding:'10px 14px', textAlign:'left', color:C.muted, fontWeight:600, fontSize:11, borderBottom:`1px solid ${C.border}`, textTransform:'uppercase', whiteSpace:'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.length === 0
                      ? <tr><td colSpan={7} style={{ padding:'2rem', textAlign:'center', color:C.muted }}>No audit logs found</td></tr>
                      : auditLogs.map((a, i) => (
                        <tr key={a.id||i} style={{ borderBottom:`1px solid ${C.border}`, background: i%2===0?'#fff':C.bg }}>
                          <td style={{ padding:'9px 14px', color:C.muted, fontSize:11 }}>{(auditPage-1)*AUDIT_PER_PAGE+i+1}</td>
                          <td style={{ padding:'9px 14px', fontWeight:600 }}>{a.user_name||'—'}</td>
                          <td style={{ padding:'9px 14px' }}>
                            <span style={{ background:actionColor(a.action)+'18', color:actionColor(a.action), padding:'2px 9px', borderRadius:20, fontSize:11, fontWeight:700 }}>{a.action}</span>
                          </td>
                          <td style={{ padding:'9px 14px', color:C.muted, fontFamily:'monospace', fontSize:11 }}>{a.table_name||'—'}</td>
                          <td style={{ padding:'9px 14px', color:C.muted, fontFamily:'monospace', fontSize:11 }}>#{a.record_id||'—'}</td>
                          <td style={{ padding:'9px 14px', color:C.muted, fontSize:12, maxWidth:220, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{a.details||'—'}</td>
                          <td style={{ padding:'9px 14px', color:C.muted, fontSize:11, whiteSpace:'nowrap' }}>{a.created_at ? new Date(a.created_at).toLocaleString('en-PH',{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}) : '—'}</td>
                        </tr>
                      ))
                    }
                  </tbody>
                </table>
              </div>
              <div style={{ display:'flex', justifyContent:'space-between', padding:'0.75rem 1.25rem', borderTop:`1px solid ${C.light}` }}>
                <span style={{ fontSize:12, color:C.muted }}>{auditTotal} records</span>
                <div style={{ display:'flex', gap:4 }}>
                  {Array.from({length:Math.min(5,auditPages)},(_,i)=>{
                    const p=auditPages<=5?i+1:auditPage<=3?i+1:auditPage>=auditPages-2?auditPages-4+i:auditPage-2+i;
                    return <button key={p} onClick={()=>setAuditPage(p)}
                      style={{ width:30,height:30,borderRadius:6,border:`1px solid ${p===auditPage?C.primary:C.border}`,background:p===auditPage?C.primary:'#fff',color:p===auditPage?'#fff':C.text,fontSize:12,cursor:'pointer' }}>{p}</button>;
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {(modal==='add'||modal==='edit') && (
        <div style={overlay} onClick={e=>e.target===e.currentTarget&&setModal(null)}>
          <div style={modalBox(680)}>
            <div style={modalHead}>
              <div style={{ fontSize:16, fontWeight:700, color:C.text }}>{modal==='add'?' Add User':' Edit User'}</div>
              <button onClick={()=>setModal(null)} style={closeBtn}></button>
            </div>
            <div style={modalBody}>
              <div style={{ display:'flex', gap:16, marginBottom:'1.25rem', alignItems:'center' }}>
                <div style={{ position:'relative' }}>
                  {imagePreview
                    ? <img src={imagePreview} alt="" style={{ width:72, height:72, borderRadius:'50%', objectFit:'cover', border:`3px solid ${C.border}` }} />
                    : <div style={{ width:72, height:72, borderRadius:'50%', background:C.light, display:'flex', alignItems:'center', justifyContent:'center', fontSize:28, color:C.muted }}></div>
                  }
                  <button type="button" onClick={()=>fileRef.current.click()}
                    style={{ position:'absolute', bottom:0, right:0, background:C.primary, border:'2px solid #fff', borderRadius:'50%', width:24, height:24, color:'#fff', fontSize:11, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}></button>
                  <input ref={fileRef} type="file" accept="image/*" style={{ display:'none' }} onChange={e=>{
                    const file=e.target.files[0]; if(!file)return;
                    setImageFile(file); setImagePreview(URL.createObjectURL(file));
                  }} />
                </div>
                <div style={{ fontSize:12, color:C.muted }}>Click the button to upload a profile photo.</div>
              </div>

              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'1rem' }}>
                <div>
                  <label style={lbl}>Full Name *</label>
                  <input value={form.name} onChange={f('name')} style={inp} placeholder="Juan dela Cruz" />
                  {formErrors.name && <div style={{ fontSize:11, color:C.danger, marginTop:3 }}> {formErrors.name}</div>}
                </div>
                <div>
                  <label style={lbl}>Email *</label>
                  <input type="email" value={form.email} onChange={f('email')} style={inp} placeholder="juan@email.com" />
                  {formErrors.email && <div style={{ fontSize:11, color:C.danger, marginTop:3 }}> {formErrors.email}</div>}
                </div>
                <div>
                  <label style={lbl}>{editId ? 'New Password (leave blank to keep)' : 'Password *'}</label>
                  <input type="password" value={form.password} onChange={f('password')} style={inp} placeholder="Min 6 characters" autoComplete="new-password" />
                  {formErrors.password && <div style={{ fontSize:11, color:C.danger, marginTop:3 }}> {formErrors.password}</div>}
                </div>
                <div>
                  <label style={lbl}>Role</label>
                  <select value={form.role} onChange={f('role')} style={inp}>
                    <option value="employee">Employee</option>
                    <option value="owner">Owner</option>
                  </select>
                </div>
                <div>
                  <label style={lbl}>Phone</label>
                  <input value={form.phone} onChange={f('phone')} style={inp} placeholder="09xxxxxxxxx" />
                  {formErrors.phone && <div style={{ fontSize:11, color:C.danger, marginTop:3 }}> {formErrors.phone}</div>}
                </div>
                <div>
                  <label style={lbl}>Gender</label>
                  <select value={form.gender} onChange={f('gender')} style={inp}>
                    <option value="">Select</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label style={lbl}>Date of Birth</label>
                  <input type="date" value={form.birth_date} onChange={f('birth_date')} style={inp} />
                </div>
                <div>
                  <label style={lbl}>Status</label>
                  <select value={form.is_active} onChange={e=>setForm(p=>({...p,is_active:Number(e.target.value)}))} style={inp}>
                    <option value={1}>Active</option>
                    <option value={0}>Inactive</option>
                  </select>
                </div>
                <div style={{ gridColumn:'1/-1' }}>
                  <label style={lbl}>Address</label>
                  <textarea value={form.address} onChange={f('address')} style={{ ...inp, minHeight:60, resize:'vertical' }} placeholder="Full address" />
                </div>
              </div>
              <div style={{ display:'flex', gap:10, marginTop:'1.25rem', justifyContent:'flex-end' }}>
                <button onClick={()=>setModal(null)} style={{ padding:'9px 22px', border:`1px solid ${C.border}`, borderRadius:9, fontSize:13, cursor:'pointer', background:'#fff' }}>Cancel</button>
                <button onClick={handleSave} disabled={loading}
                  style={{ padding:'9px 28px', background:loading?'#9ca3af':C.primary, color:'#fff', border:'none', borderRadius:9, fontSize:13, fontWeight:700, cursor:loading?'not-allowed':'pointer' }}>
                  {loading ? 'Saving...' : modal==='add' ? 'Create User' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* View Modal */}
      {modal==='view' && viewUser && (
        <div style={overlay} onClick={e=>e.target===e.currentTarget&&setModal(null)}>
          <div style={modalBox(480)}>
            <div style={modalHead}>
              <div style={{ fontSize:16, fontWeight:700 }}> User Details</div>
              <button onClick={()=>setModal(null)} style={closeBtn}></button>
            </div>
            <div style={modalBody}>
              <div style={{ display:'flex', gap:14, marginBottom:'1.25rem', alignItems:'center' }}>
                {viewUser.profile_picture
                  ? <img src={`/uploads/${viewUser.profile_picture}`} alt={viewUser.name} style={{ width:72, height:72, borderRadius:'50%', objectFit:'cover' }} />
                  : <div style={{ width:72, height:72, borderRadius:'50%', background:C.primary, color:'#fff', display:'flex', alignItems:'center', justifyContent:'center', fontSize:26, fontWeight:700 }}>
                      {viewUser.name[0]?.toUpperCase()}
                    </div>
                }
                <div>
                  <div style={{ fontSize:18, fontWeight:800 }}>{viewUser.name}</div>
                  <span style={{ padding:'3px 10px', borderRadius:20, fontSize:12, fontWeight:700, background:viewUser.role==='owner'?'#fef9c3':'#f0fdf4', color:viewUser.role==='owner'?'#92400e':'#065f46' }}>
                    {viewUser.role==='owner'?' Owner':' Employee'}
                  </span>
                </div>
              </div>
              {[
                { label:'Email',       val: viewUser.email },
                { label:'Phone',       val: viewUser.phone||'—' },
                { label:'Gender',      val: viewUser.gender||'—' },
                { label:'Age',         val: calcAge(viewUser.birth_date) + (viewUser.birth_date?' years':' —') },
                { label:'Address',     val: viewUser.address||'—' },
                { label:'Status',      val: viewUser.is_active?'Active':'Inactive' },
                { label:'Last Login',  val: fmtDT(viewUser.last_login) },
                { label:'Member Since',val: viewUser.created_at ? new Date(viewUser.created_at).toLocaleDateString('en-PH',{year:'numeric',month:'long',day:'numeric'}): '—' },
              ].map(({label,val}) => (
                <div key={label} style={{ display:'flex', justifyContent:'space-between', padding:'8px 0', borderBottom:`1px solid ${C.light}`, fontSize:13 }}>
                  <span style={{ color:C.muted }}>{label}</span>
                  <span style={{ fontWeight:600, color:C.text, textAlign:'right', maxWidth:'60%' }}>{val}</span>
                </div>
              ))}
              <div style={{ display:'flex', gap:8, marginTop:'1.25rem', justifyContent:'flex-end' }}>
                <button onClick={()=>{openEdit(viewUser);}} style={{ padding:'8px 18px', background:C.primary, color:'#fff', border:'none', borderRadius:8, fontSize:13, fontWeight:600, cursor:'pointer' }}> Edit</button>
                <button onClick={()=>setModal(null)} style={{ padding:'8px 18px', border:`1px solid ${C.border}`, borderRadius:8, fontSize:13, cursor:'pointer', background:'#fff' }}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ── ACTIVITY LOG TAB ── */}
      {tab === 'activity' && (
        <div style={{ background: C.card, borderRadius: 14, border: `1px solid ${C.border}`, overflow: 'hidden' }}>
          {/* Filters */}
          <div style={{ padding: '1rem 1.25rem', borderBottom: `1px solid ${C.light}`, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select value={activityUser} onChange={e => { setActivityUser(e.target.value); setActivityPage(1); }}
                style={{ padding: '7px 12px', border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13, color: C.text }}>
                <option value="">All Users</option>
                {users.map(u => <option key={u.id} value={u.name}>{u.name} ({u.role})</option>)}
              </select>
              <select value={activityAction} onChange={e => { setActivityAction(e.target.value); setActivityPage(1); }}
                style={{ padding: '7px 12px', border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13, color: C.text }}>
                <option value="">All Actions</option>
                <option value="CREATE">Create</option>
                <option value="UPDATE">Update</option>
                <option value="DELETE">Delete</option>
                <option value="SOFT_DELETE">Archive/Deactivate</option>
                <option value="STOCK_IN">Stock In</option>
                <option value="STOCK_OUT">Stock Out</option>
                <option value="VOID">Void</option>
                <option value="LOGIN_SUCCESS">Login</option>
                <option value="LOGIN_FAILED">Login Failed</option>
              </select>
              {(activityUser || activityAction) && (
                <button onClick={() => { setActivityUser(''); setActivityAction(''); setActivityPage(1); }}
                  style={{ padding: '7px 12px', border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, cursor: 'pointer', background: '#fff', color: C.muted }}>
                  Clear
                </button>
              )}
            </div>
            <span style={{ fontSize: 12, color: C.muted }}>{activityTotal} total actions</span>
          </div>

          {/* Table */}
          <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: 'calc(100vh - 310px)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 750 }}>
              <thead style={{ position: 'sticky', top: 0 }}>
                <tr style={{ background: C.light }}>
                  {['#', 'User', 'Role', 'Action', 'Table', 'Record ID', 'Details', 'IP Address', 'Date & Time'].map(h => (
                    <th key={h} style={{ padding: '10px 14px', textAlign: 'left', color: C.muted, fontWeight: 600, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em', borderBottom: `1px solid ${C.border}`, background: C.light, whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {activity.length === 0 ? (
                  <tr><td colSpan={9} style={{ padding: '3rem', textAlign: 'center', color: C.muted }}>
                    <div style={{ fontSize: 28, marginBottom: 8 }}></div>
                    No activity logs found
                  </td></tr>
                ) : activity.map((a, i) => {
                  const actionColor = a.action?.includes('DELETE') || a.action?.includes('VOID') ? C.danger
                    : a.action?.includes('CREATE') || a.action?.includes('STOCK_IN') ? '#16a34a'
                    : a.action?.includes('UPDATE') || a.action?.includes('STOCK_OUT') ? C.info
                    : a.action?.includes('LOGIN_FAILED') ? C.danger
                    : C.muted;
                  return (
                    <tr key={a.id || i} style={{ borderBottom: `1px solid ${C.light}`, background: i % 2 === 0 ? '#fff' : C.bg }}>
                      <td style={{ padding: '9px 14px', color: C.muted, fontSize: 11 }}>{(activityPage - 1) * 20 + i + 1}</td>
                      <td style={{ padding: '9px 14px' }}>
                        <div style={{ fontWeight: 600, color: C.text }}>{a.user_name || '—'}</div>
                      </td>
                      <td style={{ padding: '9px 14px' }}>
                        {a.user_role && (
                          <span style={{ padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: a.user_role === 'owner' ? '#fef9c3' : '#f0fdf4', color: a.user_role === 'owner' ? '#92400e' : '#065f46' }}>
                            {a.user_role}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '9px 14px' }}>
                        <span style={{ padding: '2px 9px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: actionColor + '18', color: actionColor, whiteSpace: 'nowrap' }}>
                          {a.action || '—'}
                        </span>
                      </td>
                      <td style={{ padding: '9px 14px', color: C.muted, fontFamily: 'monospace', fontSize: 11 }}>{a.table_name || '—'}</td>
                      <td style={{ padding: '9px 14px', color: C.muted, fontFamily: 'monospace', fontSize: 11 }}>#{a.record_id || '—'}</td>
                      <td style={{ padding: '9px 14px', color: C.muted, fontSize: 12, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={a.details}>{a.details || '—'}</td>
                      <td style={{ padding: '9px 14px', color: C.muted, fontFamily: 'monospace', fontSize: 11 }}>{a.ip_address || '—'}</td>
                      <td style={{ padding: '9px 14px', color: C.muted, fontSize: 12, whiteSpace: 'nowrap' }}>{fmtDT(a.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div style={{ padding: '0.75rem 1.25rem', borderTop: `1px solid ${C.light}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: C.muted }}>
            <span>Showing {activityTotal === 0 ? 0 : (activityPage - 1) * 20 + 1}–{Math.min(activityPage * 20, activityTotal)} of {activityTotal}</span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button onClick={() => setActivityPage(p => Math.max(1, p - 1))} disabled={activityPage === 1}
                style={{ padding: '4px 12px', border: `1px solid ${C.border}`, borderRadius: 7, fontSize: 12, cursor: activityPage === 1 ? 'not-allowed' : 'pointer', background: activityPage === 1 ? C.light : '#fff', color: activityPage === 1 ? C.border : C.text }}>Prev</button>
              {Array.from({ length: Math.min(5, activityPages) }, (_, i) => {
                const p = activityPages <= 5 ? i + 1 : activityPage <= 3 ? i + 1 : activityPage >= activityPages - 2 ? activityPages - 4 + i : activityPage - 2 + i;
                return (
                  <button key={p} onClick={() => setActivityPage(p)}
                    style={{ width: 30, height: 30, borderRadius: 7, border: `1px solid ${p === activityPage ? C.primary : C.border}`, background: p === activityPage ? C.primary : '#fff', color: p === activityPage ? '#fff' : C.text, fontSize: 12, cursor: 'pointer', fontWeight: p === activityPage ? 700 : 400 }}>{p}</button>
                );
              })}
              <button onClick={() => setActivityPage(p => Math.min(activityPages, p + 1))} disabled={activityPage === activityPages}
                style={{ padding: '4px 12px', border: `1px solid ${C.border}`, borderRadius: 7, fontSize: 12, cursor: activityPage === activityPages ? 'not-allowed' : 'pointer', background: activityPage === activityPages ? C.light : '#fff', color: activityPage === activityPages ? C.border : C.text }}>Next</button>
            </div>
          </div>
        </div>
      )}

    </Layout>
  );
}