const bcrypt = require('bcrypt');
const db     = require('../config/db');
const multer = require('multer');
const path   = require('path');
const fs     = require('fs');

// Multer setup
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = 'uploads/';
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    cb(null, `user_${Date.now()}${path.extname(file.originalname)}`);
  }
});
exports.upload = multer({ storage, limits: { fileSize: 2 * 1024 * 1024 } });

// GET /api/users
exports.getAll = async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT id, name, email, phone, address, gender, birth_date,
              profile_picture, role, is_active, last_login, created_at
       FROM users ORDER BY created_at DESC`
    );
    res.json(rows);
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
};

// GET /api/users/:id
exports.getOne = async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT id, name, email, phone, address, gender, birth_date,
              profile_picture, role, is_active, last_login, created_at
       FROM users WHERE id = ?`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ message: 'User not found' });
    res.json(rows[0]);
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
};

// POST /api/users
exports.create = async (req, res) => {
  try {
    const { name, email, password, role, phone, address, gender, birth_date } = req.body;
    const hashed = await bcrypt.hash(password, 10);
    const pic = req.file ? req.file.filename : null;
    const [result] = await db.execute(
      `INSERT INTO users (name, email, password, role, phone, address, gender, birth_date, profile_picture)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [name, email, hashed, role || 'employee', phone || null, address || null, gender || null, birth_date || null, pic]
    );
    res.status(201).json({ id: result.insertId, message: 'User created' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'Email already exists' });
    res.status(500).json({ message: 'Server error' });
  }
};

// PUT /api/users/:id
exports.update = async (req, res) => {
  try {
    const { name, email, role, is_active, password, phone, address, gender, birth_date } = req.body;
    const pic = req.file ? req.file.filename : null;

    let sql, params;
    if (password && pic) {
      const hashed = await bcrypt.hash(password, 10);
      sql = `UPDATE users SET name=?, email=?, role=?, is_active=?, password=?, phone=?, address=?, gender=?, birth_date=?, profile_picture=? WHERE id=?`;
      params = [name, email, role, is_active, hashed, phone||null, address||null, gender||null, birth_date||null, pic, req.params.id];
    } else if (password) {
      const hashed = await bcrypt.hash(password, 10);
      sql = `UPDATE users SET name=?, email=?, role=?, is_active=?, password=?, phone=?, address=?, gender=?, birth_date=? WHERE id=?`;
      params = [name, email, role, is_active, hashed, phone||null, address||null, gender||null, birth_date||null, req.params.id];
    } else if (pic) {
      sql = `UPDATE users SET name=?, email=?, role=?, is_active=?, phone=?, address=?, gender=?, birth_date=?, profile_picture=? WHERE id=?`;
      params = [name, email, role, is_active, phone||null, address||null, gender||null, birth_date||null, pic, req.params.id];
    } else {
      sql = `UPDATE users SET name=?, email=?, role=?, is_active=?, phone=?, address=?, gender=?, birth_date=? WHERE id=?`;
      params = [name, email, role, is_active, phone||null, address||null, gender||null, birth_date||null, req.params.id];
    }
    await db.execute(sql, params);
    res.json({ message: 'User updated' });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
};

// DELETE /api/users/:id
exports.remove = async (req, res) => {
  try {
    if (parseInt(req.params.id) === req.user.id) return res.status(400).json({ message: 'Cannot delete your own account' });
    await db.execute('UPDATE users SET is_active = 0 WHERE id = ?', [req.params.id]);
    res.json({ message: 'User deactivated' });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
};

// POST /api/users/:id/change-password
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const [rows] = await db.execute('SELECT password FROM users WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ message: 'User not found' });
    const match = await bcrypt.compare(currentPassword, rows[0].password);
    if (!match) return res.status(400).json({ message: 'Current password is incorrect' });
    const hashed = await bcrypt.hash(newPassword, 10);
    await db.execute('UPDATE users SET password = ? WHERE id = ?', [hashed, req.params.id]);
    res.json({ message: 'Password changed' });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
};