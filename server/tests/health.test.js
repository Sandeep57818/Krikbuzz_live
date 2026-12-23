const request = require('supertest');
const app = require('../src/app');

describe('health', () => {
  it('GET /api/health returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('signup validates input', async () => {
    const res = await request(app).post('/api/auth/signup').send({ email: 'bad' });
    expect(res.status).toBe(400);
  });

  it('protected-style 404 for unknown route', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
  });
});
