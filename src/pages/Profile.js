import { useState, useEffect, useRef } from 'react';
import api from '../utils/api';
import Layout from '../components/Layout';
import toast from 'react-hot-toast';

function calcAge(birth_date) {
  if (!birth_date) return null;
  const today = new Date();
  const dob = new Date(birth_date);
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
  return age;
}

const inp = {
  width: '100%', padding: '9px 12px', border: '1.5px solid #e5e7eb',
  borderRadius: 8, fontSize: 13, boxSizing: 'border-box', outline: 'none', fontFamily: 'inherit',
  background: '#fff'
};
const lbl = {
  display: 'block', fontSize: 11, fontWeight: 600, color: '#6b7280',
  marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.05em'
};

export default function Profile() {
  const [user, setUser]               = useState(null);
  const [form, setForm]               = useState({});
  const [editing, setEditing]         = useState(false);
  const [imageFile, setImageFile]     = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [loading, setLoading]         = useState(false);
  const [pwForm, setPwForm]           = useState({ current: '', newPw: '', confirm: '' });
  const [pwLoading, setPwLoading]     = useState(false);
  const fileRef = useRef();

  const loadMe = async () => {
    try {
      // Get current user id from token
      const token = localStorage.getItem('accessToken');
      const payload = JSON.parse(atob(token.split('.')[1]));
      const { data } = await api.get(`/users/${payload.id}`);
      setUser(data);
      setForm({
        name: data.name || '', phone: data.phone || '',
        address: data.address || '', gender: data.gender || '',
        birth_date: data.birth_date ? data.birth_date.split('T')[0] : ''
      });
      setImagePreview(data.profile_picture ? `/uploads/${data.profile_picture}` : null);
    } catch { toast.error('Failed to load profile'); }
  };

  useEffect(() => { loadMe(); }, []);

  const handleImageChange = e => {
    const file = e.target.files[0];
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const handleSave = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('accessToken');
      const payload = JSON.parse(atob(token.split('.')[1]));
      const fd = new FormData();
      fd.append('name', form.name);
      fd.append('phone', form.phone || '');
      fd.append('address', form.address || '');
      fd.append('gender', form.gender || '');
      fd.append('birth_date', form.birth_date || '');
      fd.append('email', user.email);
      fd.append('role', user.role);
      fd.append('is_active', user.is_active);
      if (imageFile) fd.append('profile_picture', imageFile);
      await api.put(`/users/${payload.id}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('Profile updated!');
      setEditing(false);
      setImageFile(null);
      loadMe();
    } catch { toast.error('Error updating profile'); }
    finally { setLoading(false); }
  };

  const handleChangePassword = async () => {
    if (!pwForm.current || !pwForm.newPw) { toast.error('Fill in all password fields'); return; }
    if (pwForm.newPw !== pwForm.confirm) { toast.error('New passwords do not match'); return; }
    if (pwForm.newPw.length < 6) { toast.error('Password must be at least 6 characters'); return; }
    setPwLoading(true);
    try {
      const token = localStorage.getItem('accessToken');
      const payload = JSON.parse(atob(token.split('.')[1]));
      await api.post(`/users/${payload.id}/change-password`, {
        currentPassword: pwForm.current,
        newPassword: pwForm.newPw
      });
      toast.success('Password changed!');
      setPwForm({ current: '', newPw: '', confirm: '' });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error changing password');
    } finally { setPwLoading(false); }
  };

  const f = k => e => setForm(p => ({ ...p, [k]: e.target.value }));

  if (!user) return <Layout><div style={{ padding: '2rem', textAlign: 'center', color: '#9ca3af' }}>Loading...</div></Layout>;

  const age = calcAge(user.birth_date);

  return (
    <Layout>
      <div style={{ maxWidth: 800, margin: '0 auto' }}>

        {/* Profile Card */}
        <div style={{ background: '#fff', borderRadius: 16, border: '1px solid #e5e7eb', overflow: 'hidden', marginBottom: '1.5rem' }}>

          {/* Cover */}
          <div style={{ background: 'linear-gradient(135deg, #065f46, #047857)', height: 120, position: 'relative' }} />

          {/* Avatar + Name */}
          <div style={{ padding: '0 2rem 1.5rem', position: 'relative' }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: -45 }}>
              <div style={{ position: 'relative' }}>
                {imagePreview
                  ? <img src={imagePreview} alt={user.name}
                      style={{ width: 90, height: 90, borderRadius: '50%', objectFit: 'cover', border: '4px solid #fff', boxShadow: '0 2px 8px rgba(0,0,0,0.15)' }} />
                  : <div style={{ width: 90, height: 90, borderRadius: '50%', background: '#065f46', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 32, fontWeight: 700, border: '4px solid #fff', boxShadow: '0 2px 8px rgba(0,0,0,0.15)' }}>
                      {user.name?.[0]?.toUpperCase()}
                    </div>}
                {editing && (
                  <button onClick={() => fileRef.current.click()}
                    style={{ position: 'absolute', bottom: 0, right: 0, background: '#065f46', border: '2px solid #fff', borderRadius: '50%', width: 26, height: 26, color: '#fff', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    📷
                  </button>
                )}
                <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleImageChange} />
              </div>
              {!editing
                ? <button onClick={() => setEditing(true)}
                    style={{ padding: '8px 18px', background: '#065f46', color: '#fff', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                    ✏️ Edit Profile
                  </button>
                : <div style={{ display: 'flex', gap: 8 }}>
                    <button onClick={() => { setEditing(false); setImageFile(null); loadMe(); }}
                      style={{ padding: '8px 18px', border: '1.5px solid #e5e7eb', borderRadius: 8, fontSize: 13, cursor: 'pointer', background: '#fff', color: '#374151', fontWeight: 500 }}>
                      Cancel
                    </button>
                    <button onClick={handleSave} disabled={loading}
                      style={{ padding: '8px 18px', background: loading ? '#9ca3af' : '#065f46', color: '#fff', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                      {loading ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>}
            </div>

            <div style={{ marginTop: 12 }}>
              <h2 style={{ fontSize: 20, fontWeight: 700, color: '#111827', margin: 0 }}>{user.name}</h2>
              <div style={{ display: 'flex', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
                <span style={{ background: '#f0fdf4', color: '#065f46', padding: '3px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600, textTransform: 'capitalize' }}>{user.role}</span>
                <span style={{ background: user.is_active ? '#dcfce7' : '#fee2e2', color: user.is_active ? '#16a34a' : '#dc2626', padding: '3px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600 }}>
                  {user.is_active ? 'Active' : 'Inactive'}
                </span>
                {age !== null && <span style={{ background: '#f3f4f6', color: '#6b7280', padding: '3px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600 }}>{age} years old</span>}
              </div>
            </div>
          </div>
        </div>

        {/* Personal Information */}
        <div style={{ background: '#fff', borderRadius: 16, border: '1px solid #e5e7eb', padding: '1.5rem', marginBottom: '1.5rem' }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, color: '#111827', margin: '0 0 1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid #f3f4f6' }}>
            👤 Personal Information
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={lbl}>Full Name</label>
              {editing
                ? <input value={form.name} onChange={f('name')} style={inp} />
                : <div style={{ fontSize: 14, color: '#111827', fontWeight: 500, padding: '9px 0' }}>{user.name || '—'}</div>}
            </div>
            <div>
              <label style={lbl}>Email Address</label>
              <div style={{ fontSize: 14, color: '#6b7280', padding: '9px 0' }}>{user.email}</div>
            </div>
            <div>
              <label style={lbl}>Phone Number</label>
              {editing
                ? <input value={form.phone} onChange={f('phone')} placeholder="09123456789" style={inp} />
                : <div style={{ fontSize: 14, color: '#111827', fontWeight: 500, padding: '9px 0' }}>{user.phone || '—'}</div>}
            </div>
            <div>
              <label style={lbl}>Gender</label>
              {editing
                ? <select value={form.gender} onChange={f('gender')} style={inp}>
                    <option value="">Select</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                : <div style={{ fontSize: 14, color: '#111827', fontWeight: 500, padding: '9px 0', textTransform: 'capitalize' }}>{user.gender || '—'}</div>}
            </div>
            <div>
              <label style={lbl}>Date of Birth</label>
              {editing
                ? <input type="date" value={form.birth_date} onChange={f('birth_date')} style={inp} />
                : <div style={{ fontSize: 14, color: '#111827', fontWeight: 500, padding: '9px 0' }}>
                    {user.birth_date ? new Date(user.birth_date).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' }) : '—'}
                  </div>}
            </div>
            <div>
              <label style={lbl}>Age</label>
              <div style={{ fontSize: 14, color: '#111827', fontWeight: 500, padding: '9px 0' }}>{age !== null ? `${age} years old` : '—'}</div>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={lbl}>Address</label>
              {editing
                ? <textarea value={form.address} onChange={f('address')} placeholder="Your address" style={{ ...inp, minHeight: 60, resize: 'vertical' }} />
                : <div style={{ fontSize: 14, color: '#111827', fontWeight: 500, padding: '9px 0' }}>{user.address || '—'}</div>}
            </div>
          </div>
        </div>

        {/* Change Password */}
        <div style={{ background: '#fff', borderRadius: 16, border: '1px solid #e5e7eb', padding: '1.5rem' }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, color: '#111827', margin: '0 0 1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid #f3f4f6' }}>
            🔒 Change Password
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={lbl}>Current Password</label>
              <input type="password" value={pwForm.current} onChange={e => setPwForm(p => ({ ...p, current: e.target.value }))}
                placeholder="Current password" autoComplete="current-password" style={inp} />
            </div>
            <div>
              <label style={lbl}>New Password</label>
              <input type="password" value={pwForm.newPw} onChange={e => setPwForm(p => ({ ...p, newPw: e.target.value }))}
                placeholder="New password" autoComplete="new-password" style={inp} />
            </div>
            <div>
              <label style={lbl}>Confirm Password</label>
              <input type="password" value={pwForm.confirm} onChange={e => setPwForm(p => ({ ...p, confirm: e.target.value }))}
                placeholder="Confirm password" autoComplete="new-password" style={inp} />
            </div>
          </div>
          <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'flex-end' }}>
            <button onClick={handleChangePassword} disabled={pwLoading}
              style={{ padding: '9px 22px', background: pwLoading ? '#9ca3af' : '#065f46', color: '#fff', border: 'none', borderRadius: 9, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              {pwLoading ? 'Changing...' : '🔒 Change Password'}
            </button>
          </div>
        </div>

      </div>
    </Layout>
  );
}