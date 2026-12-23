require('dotenv').config();
const http = require('http');
const app = require('./app');

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is missing in .env');
  process.exit(1);
}

const PORT = process.env.PORT || 4000;
const server = http.createServer(app);

// WebSocket hub will be attached to `server` later.
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
