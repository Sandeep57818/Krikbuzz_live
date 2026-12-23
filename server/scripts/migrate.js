require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/db');

async function run() {
  const dir = path.join(__dirname, '..', 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    console.log('Running', file);
    await pool.query(fs.readFileSync(path.join(dir, file), 'utf8'));
  }
  console.log('Migrations complete');
  await pool.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
