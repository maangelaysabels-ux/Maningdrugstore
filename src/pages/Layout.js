// components/Layout.js
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';

const navItems = [
  { to: '/dashboard',  label: 'Dashboard',     roles: ['owner','employee'] },
  { to: '/pos',        label: 'Transaction',    roles: ['owner','employee'] },
  { to: '/inventory',  label: 'Inventory',      roles: ['owner','employee'] },
  { to: '/sales',      label: 'Sales History',  roles: ['owner','employee'] },
  { to: '/reports',    label: 'Reports',        roles: ['owner'] },
  { to: '/users',      label: 'Users',          roles: ['owner'] },
];

export default function Layout({ children }) {
  const { user, logout, isOwner } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    toast.success('Logged out successfully');
    navigate('/login');
  };

  const allowed = navItems.filter(n => n.roles.includes(user?.role));

  return (
    <div style={{ display:'flex', minHeight:'100vh', fontFamily:"'DM Sans', sans-serif", background:'#f8fafc' }}>
      {/* Sidebar */}
      <aside style={{ width:220, background:'#065f46', display:'flex', flexDirection:'column', flexShrink:0, position:'fixed', top:0, bottom:0, left:0, zIndex:100 }}>
        {/* Brand */}
        <div style={{ padding:'1.5rem 1.25rem 1rem', borderBottom:'1px solid rgba(255,255,255,0.1)' }}>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <div>
              <div style={{ color:'#fff', fontWeight:700, fontSize:14, lineHeight:1.2 }}>ManingDrugStore</div>
              <div style={{ color:'rgba(255,255,255,0.5)', fontSize:10, textTransform:'uppercase', letterSpacing:'0.08em' }}>Inventory System</div>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav style={{ flex:1, padding:'0.75rem' }}>
          {allowed.map(item => (
            <NavLink key={item.to} to={item.to} style={({ isActive }) => ({
              display:'flex', alignItems:'center', gap:10, padding:'9px 12px',
              borderRadius:8, marginBottom:2, textDecoration:'none', fontSize:13,
              background: isActive ? 'rgba(255,255,255,0.18)' : 'transparent',
              color: isActive ? '#fff' : 'rgba(255,255,255,0.65)',
              fontWeight: isActive ? 600 : 400,
            })}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* User info + Profile link */}
        <div style={{ padding:'1rem', borderTop:'1px solid rgba(255,255,255,0.1)' }}>
          <NavLink to="/profile" style={{ textDecoration:'none', display:'block', marginBottom:8 }}>
            <div style={{ display:'flex', alignItems:'center', gap:8, padding:'6px 8px', borderRadius:8, background:'rgba(255,255,255,0.06)', cursor:'pointer' }}>
              {user?.profile_picture
                ? <img src={`/uploads/${user.profile_picture}`} alt={user?.name}
                    style={{ width:32, height:32, borderRadius:'50%', objectFit:'cover', border:'2px solid rgba(255,255,255,0.3)' }} />
                : <div style={{ width:32, height:32, borderRadius:'50%', background:'rgba(255,255,255,0.2)', color:'#fff', display:'flex', alignItems:'center', justifyContent:'center', fontSize:14, fontWeight:700 }}>
                    {user?.name?.[0]?.toUpperCase()}
                  </div>
              }
              <div>
                <div style={{ fontWeight:600, color:'#fff', fontSize:12, lineHeight:1.2 }}>{user?.name}</div>
                <div style={{ color:'rgba(255,255,255,0.5)', fontSize:10, textTransform:'capitalize' }}>
                  {isOwner ? 'Owner' : 'Employee'}
                </div>
              </div>
            </div>
          </NavLink>
          <button onClick={handleLogout} style={{ width:'100%', padding:'7px', background:'rgba(255,255,255,0.08)', border:'1px solid rgba(255,255,255,0.2)', borderRadius:7, color:'rgba(255,255,255,0.8)', fontSize:12, cursor:'pointer', transition:'background 0.15s' }}
            onMouseEnter={e => e.target.style.background='rgba(255,255,255,0.18)'}
            onMouseLeave={e => e.target.style.background='rgba(255,255,255,0.08)'}>
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main style={{ flex:1, marginLeft:220, padding:'1.5rem', minHeight:'100vh' }}>
        {children}
      </main>
    </div>
  );
}