import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';

const navItems = [
  { to: '/dashboard',  label: 'Dashboard', roles: ['owner','employee'] },
  { to: '/pos',        label: 'Point of Sale',roles: ['owner','employee'] },
  { to: '/inventory',  label: 'Inventory',roles: ['owner','employee'] },
  { to: '/sales',      label: 'Sales History',  roles: ['owner','employee'] },
  { to: '/reports',    label: 'Reports',roles: ['owner'] },
  { to: '/users',      label: 'Users', roles: ['owner'] },
];

export default function Layout({ children }) {
  const { user, logout, isOwner } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    toast.success('Logged out');
    navigate('/login');
  };

  const allowed = navItems.filter(n => n.roles.includes(user?.role));

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden', fontFamily: "'DM Sans', sans-serif", background: '#f8fafc' }}>
      {/* Sidebar */}
      <aside style={{ width: 200, background: '#065f46', display: 'flex', flexDirection: 'column', flexShrink: 0, height: '100vh', position: 'fixed', top: 0, bottom: 0, left: 0, zIndex: 100 }}>
        {/* Brand */}
        <div style={{ padding: '1.5rem 1.25rem 1rem', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 24 }}></span>
            <div>
              <div style={{ color: '#fff', fontWeight: 700, fontSize: 14, lineHeight: 1.2 }}>ManingDrugStore</div>
              <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Inventory System</div>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav style={{ flex: 1, padding: '0.75rem 0.75rem' }}>
          {allowed.map(item => (
            <NavLink key={item.to} to={item.to} style={({ isActive }) => ({
              display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px',
              borderRadius: 8, marginBottom: 2, textDecoration: 'none', fontSize: 13,
              background: isActive ? 'rgba(255,255,255,0.18)' : 'transparent',
              color: isActive ? '#fff' : 'rgba(255,255,255,0.65)',
              fontWeight: isActive ? 600 : 400,
            })}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* User info */}
        <div style={{ padding: '1rem', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
          <div style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12, marginBottom: 8 }}>
            <div style={{ fontWeight: 600, color: '#fff', fontSize: 13 }}>{user?.name}</div>
            <div style={{ textTransform: 'capitalize', marginTop: 2 }}>
              {isOwner ? 'Owner' : 'Employee'}
            </div>
          </div>
          <button onClick={handleLogout} style={{ width: '100%', padding: '7px', background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 7, color: 'rgba(255,255,255,0.8)', fontSize: 12, cursor: 'pointer' }}>
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main */}
      <main style={{ flex: 1, marginLeft: 200, padding: '1.25rem 1.5rem', height: '100vh', overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
        {children}
      </main>
    </div>
  );
}