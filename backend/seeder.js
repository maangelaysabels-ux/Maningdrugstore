// seeder.js
require('dotenv').config();
const bcrypt = require('bcrypt');
const pool   = require('./config/db');

const ROUNDS = parseInt(process.env.BCRYPT_ROUNDS) || 12;

const seed = async () => {
  try {
    console.log('🌱 Seeding database...');

    // Users
    await pool.execute('DELETE FROM refresh_tokens');
    await pool.execute('DELETE FROM users');

    const ownerPass    = await bcrypt.hash('Owner@1234', ROUNDS);
    const employeePass = await bcrypt.hash('Staff@1234', ROUNDS);

    await pool.execute(
      'INSERT INTO users (name,email,password,role) VALUES (?,?,?,?)',
      ['Store Owner','owner@maningdrugstore.com', ownerPass, 'owner']
    );
    await pool.execute(
      'INSERT INTO users (name,email,password,role) VALUES (?,?,?,?)',
      ['Store Employee','employee@maningdrugstore.com', employeePass, 'employee']
    );

    console.log('✅ Users seeded');
    console.log('   👑 Owner:    owner@maningdrugstore.com / Owner@1234');
    console.log('   👤 Employee: employee@maningdrugstore.com / Staff@1234');
    process.exit(0);
  } catch (err) {
    console.error('❌ Seeder error:', err.message);
    process.exit(1);
  }
};

seed();