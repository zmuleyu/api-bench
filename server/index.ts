import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { proxyRouter } from './proxy';

const app = new Hono();

app.use('*', cors({ origin: 'http://localhost:5173' }));
app.route('/api', proxyRouter);

app.get('/health', (c) => c.json({ status: 'ok' }));

const PORT = 3001;
console.log(`api-bench server running on http://localhost:${PORT}`);

serve({ fetch: app.fetch, port: PORT });
