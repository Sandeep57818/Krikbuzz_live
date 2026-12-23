require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool } = require('../src/db');

async function run() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env');
  const hash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  await pool.query(
    `INSERT INTO users (email, password_hash, name, role)
     VALUES ($1, $2, 'Admin', 'admin')
     ON CONFLICT (email) DO UPDATE SET role = 'admin', password_hash = EXCLUDED.password_hash`,
    [ADMIN_EMAIL.toLowerCase(), hash]
  );
  console.log('Admin ready:', ADMIN_EMAIL);
  await pool.end();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
