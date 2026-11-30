const express = require('express');
const path = require('path');
const fs = require('fs');
const { router } = require('./api');

const app = express();
app.disable('x-powered-by');
// Behind Render/Railway/Nginx, req.ip must be the real client IP or every
// per-IP rate limit becomes one shared bucket for all users.
if (process.env.TRUST_PROXY === '1' || process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use((req, res, next) => {
  if (req.path.startsWith('/api')) res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  next();
});
// 4mb: X-ray vault uploads images as base64 JSON (capped ~2.1 MB in api.js).
app.use(express.json({ limit: '4mb', verify: (req, _res, buf) => { req.rawBody = Buffer.from(buf); } }));

app.use('/api', router);
// Unknown API paths return JSON 404, never the SPA HTML.
app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }));

// Serve built frontend in production
const dist = path.join(__dirname, '..', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// JSON error handler: log server-side, return a generic 500 (no stack leaks).
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[error]', req.method, req.path, String(err && err.message || err).slice(0, 300));
  if (res.headersSent) return;
  res.status(err.status || 500).json({ error: 'Something went wrong. Please try again.' });
});

const PORT = process.env.PORT || 4000;
const server = app.listen(PORT, () => {
  console.log(`Dentist OS server running on http://localhost:${PORT}`);
});
// Graceful shutdown so deploys don't cut in-flight writes.
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
