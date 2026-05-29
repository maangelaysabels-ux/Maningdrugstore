import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';

export default function Login() {
  const { login } = useAuth();
  const navigate  = useNavigate();
  const [form, setForm]       = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [showPw, setShowPw]   = useState(false);
  const [errors, setErrors]   = useState({ email: '', password: '' });

  const handleSubmit = async e => {
    e.preventDefault();
    const errs = {};
    if (!form.email.trim())    errs.email    = 'Email is required';
    if (!form.password.trim()) errs.password = 'Password is required';
    if (Object.keys(errs).length) { setErrors(errs); return; }
    setErrors({ email: '', password: '' });
    setLoading(true);
    try {
      const user = await login(form.email, form.password);
      toast.success(`Welcome back, ${user.name}!`);
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg, #064e3b 0%, #065f46 50%, #047857 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', fontFamily: "'DM Sans', sans-serif" }}>
      <div style={{ width: '100%', maxWidth: 900, background: '#fff', borderRadius: 24, boxShadow: '0 25px 60px rgba(0,0,0,0.35)', overflow: 'hidden', display: 'flex', minHeight: 500 }}>

        {/* Left Panel — Branding */}
        <div style={{ flex: 1, background: 'linear-gradient(160deg, #064e3b 0%, #065f46 60%, #047857 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '3rem 2rem', position: 'relative', overflow: 'hidden' }}>
          {/* decorative circles */}
          <div style={{ position: 'absolute', top: -60, left: -60, width: 220, height: 220, borderRadius: '50%', background: 'rgba(255,255,255,0.05)' }} />
          <div style={{ position: 'absolute', bottom: -40, right: -40, width: 160, height: 160, borderRadius: '50%', background: 'rgba(255,255,255,0.05)' }} />
          <div style={{ position: 'absolute', top: '50%', right: -80, width: 200, height: 200, borderRadius: '50%', background: 'rgba(255,255,255,0.04)' }} />



          <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 800, margin: '0 0 8px', textAlign: 'center', letterSpacing: '-0.5px' }}>ManingDrugStore</h1>
          <p style={{ color: 'rgba(255,255,255,0.65)', fontSize: 13, margin: 0, textAlign: 'center', lineHeight: 1.5 }}>
            A Barcode-Based Pharmacy<br/>Inventory Monitoring System
          </p>

          {/* Bottom tag */}
          <div style={{ position: 'absolute', bottom: 20, fontSize: 11, color: 'rgba(255,255,255,0.35)', letterSpacing: '0.05em' }}>
            with Receipt Printing
          </div>
        </div>

        {/* Right Panel — Form */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '3rem 2.5rem' }}>
          <div style={{ width: '100%', maxWidth: 340 }}>
            <h2 style={{ fontSize: 24, fontWeight: 700, color: '#111827', margin: '0 0 6px' }}>Welcome!</h2>
            <p style={{ fontSize: 13, color: '#6b7280', margin: '0 0 2rem' }}>Please login to continue.</p>

            <form onSubmit={handleSubmit}>
              {/* Username/Email */}
              <div style={{ marginBottom: '1.1rem' }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Email</label>
                <input
                    type="email"
                    value={form.email}
                    onChange={e => { setForm(p => ({ ...p, email: e.target.value })); setErrors(p => ({ ...p, email: '' })); }}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); document.getElementById('pw-input').focus(); } }}
                    placeholder="Enter email"
                    style={{ width: '100%', padding: '11px 14px', border: `1.5px solid ${errors.email ? '#dc2626' : '#e5e7eb'}`, borderRadius: 10, fontSize: 14, outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' }}
                    onFocus={e => e.target.style.borderColor = errors.email ? '#dc2626' : '#065f46'}
                    onBlur={e => e.target.style.borderColor = errors.email ? '#dc2626' : '#e5e7eb'}
                  />
                {errors.email && <div style={{ fontSize: 11, color: '#dc2626', marginTop: 4 }}>{errors.email} !</div>}
              </div>

              {/* Password */}
              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Password</label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="pw-input"
                    type={showPw ? 'text' : 'password'}
                    value={form.password}
                    onChange={e => { setForm(p => ({ ...p, password: e.target.value })); setErrors(p => ({ ...p, password: '' })); }}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleSubmit(e); } }}
                    placeholder="Enter password"
                    style={{ width: '100%', padding: '11px 40px 11px 14px', border: `1.5px solid ${errors.password ? '#dc2626' : '#e5e7eb'}`, borderRadius: 10, fontSize: 14, outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' }}
                    onFocus={e => e.target.style.borderColor = errors.password ? '#dc2626' : '#065f46'}
                    onBlur={e => e.target.style.borderColor = errors.password ? '#dc2626' : '#e5e7eb'}
                  />
                  <button type="button" onClick={() => setShowPw(p => !p)}
                    style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', cursor: 'pointer', fontSize: 12, color: '#9ca3af', padding: 0, fontWeight: 600 }}>
                    {showPw ? 'Hide' : 'Show'}
                  </button>
                </div>
                {errors.password && <div style={{ fontSize: 11, color: '#dc2626', marginTop: 4 }}>{errors.password} !</div>}
              </div>

              {/* Login button */}
              <button
                type="submit" disabled={loading}
                style={{ width: '100%', padding: '12px', background: loading ? '#9ca3af' : '#065f46', color: '#fff', border: 'none', borderRadius: 10, fontSize: 15, fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer', letterSpacing: '0.05em' }}
              >
                {loading ? 'Signing in...' : 'LOGIN'}
              </button>
            </form>

            <div style={{ marginTop: '1.5rem', padding: '0.85rem 1rem', background: '#f0fdf4', borderRadius: 10, fontSize: 11, color: '#166534', lineHeight: 1.6 }}>
              <strong>Demo credentials:</strong><br/>
              Owner: owner@maningdrugstore.com / Owner@1234<br/>
              Employee: employee@maningdrugstore.com / Staff@1234
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}