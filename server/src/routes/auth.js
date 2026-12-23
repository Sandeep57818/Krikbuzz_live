const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');

const router = express.Router();

const sign = (u) =>
  jwt.sign({ id: u.id, role: u.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role });

router.post('/signup', async (req, res, next) => {
  try {
    const { email, password, name } = req.body || {};
    if (![email, password, name].every((v) => typeof v === 'string' && v.trim())) {
      return res.status(400).json({ error: 'email, password and name are required' });
    }
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 6) {
      return res.status(400).json({ error: 'Invalid email or password too short (min 6)' });
    }
    const hash = await bcrypt.hash(password, 10);
    // role is always 'fan' on signup; admins are created only via seed script
    const { rows } = await db.query(
      `INSERT INTO users (email, password_hash, name, role)
       VALUES ($1, $2, $3, 'fan') RETURNING id, email, name, role`,
      [email.trim().toLowerCase(), hash, name.trim()]
    );
    res.status(201).json({ token: sign(rows[0]), user: publicUser(rows[0]) });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Email already registered' });
    next(e);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'email and password are required' });
    }
    const { rows } = await db.query('SELECT * FROM users WHERE email = $1', [
      email.trim().toLowerCase(),
    ]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    res.json({ token: sign(user), user: publicUser(user) });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
