import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';

import Login     from './pages/Login';
import Dashboard from './pages/Dashboard';
import POS       from './pages/POS';
import Inventory from './pages/Inventory';
import Sales     from './pages/Sales';
import Reports   from './pages/Reports';   // ← ADDED
import Users     from './pages/Users';
import Profile   from './pages/Profile';

function PrivateRoute({ children, ownerOnly = false }) {
  const { user, loading } = useAuth();

  if (loading) return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'100vh', background:'#f8fafc' }}>
      <div style={{ textAlign:'center', color:'#6b7280' }}>
        <div style={{ fontSize: 32, marginBottom: 8 }}>💊</div>
        <div style={{ fontSize: 14 }}>Loading ManingDrugStore...</div>
      </div>
    </div>
  );

  if (!user) return <Navigate to="/login" replace />;
  if (ownerOnly && user.role !== 'owner') return <Navigate to="/dashboard" replace />;
  return children;
}

function AppRoutes() {
  const { user, loading } = useAuth();
  if (loading) return null;

  return (
    <Routes>
      <Route path="/login"     element={!user ? <Login /> : <Navigate to="/dashboard" replace />} />
      <Route path="/dashboard" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
      <Route path="/pos"       element={<PrivateRoute><POS /></PrivateRoute>} />
      <Route path="/inventory" element={<PrivateRoute><Inventory /></PrivateRoute>} />
      <Route path="/sales"     element={<PrivateRoute><Sales /></PrivateRoute>} />
      <Route path="/reports"   element={<PrivateRoute ownerOnly><Reports /></PrivateRoute>} />  {/* ← FIXED */}
      <Route path="/users"     element={<PrivateRoute ownerOnly><Users /></PrivateRoute>} />
      <Route path="/profile"   element={<PrivateRoute><Profile /></PrivateRoute>} />
      <Route path="*"          element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 3000,
            style: { borderRadius: '10px', background: '#111827', color: '#fff', fontSize: '13px' },
            success: { iconTheme: { primary: '#065f46', secondary: '#fff' } },
          }}
        />
      </AuthProvider>
    </BrowserRouter>
  );
}