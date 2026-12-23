// Serve only public assets; never start production services or load credentials.
const express = require('express');
const path = require('node:path');
const app = express();
const root = path.resolve(__dirname, '../../public');
app.get(['/demo', '/demo/dashboard', '/demo/settings', '/demo/server/:id', '/demo/server/:id/:section'], (_req, res) => res.sendFile(path.join(root, 'demo.html')));
app.get(['/dashboard', '/dashboard/settings', '/dashboard/server/:id', '/dashboard/server/:id/:section'], (_req, res) => res.sendFile(path.join(root, 'dashboard.html')));
app.get('/docs', (_req, res) => res.sendFile(path.join(root, 'docs.html')));
app.get('/changelog', (_req, res) => res.sendFile(path.join(root, 'changelog.html')));
app.use(require('../../server/middleware/staticTextDelivery').createStaticTextDelivery(root));
app.use(express.static(root));
app.listen(4173, '127.0.0.1');
