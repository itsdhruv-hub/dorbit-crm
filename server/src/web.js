import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../../client/dist');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.static(distDir));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'techno-dorbit-crm-web', database: 'supabase' });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Techno Dorbit CRM web server running on port ${PORT}`);
});
