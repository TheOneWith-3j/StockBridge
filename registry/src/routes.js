import { Router } from 'express';
import * as store from './store.js';
import { subscribe, subscriberCount } from './events.js';

const KEEP_ALIVE_MS = 15_000;
const CLIENT_RETRY_MS = 3_000;

export function createRouter({ role, peerSync }) {
  const router = Router();

  // Server-Sent Events stream of catalog changes. A subscriber gets the
  // current catalog first, then one message per change.
  router.get('/events', (req, res) => {
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();

    res.write(`retry: ${CLIENT_RETRY_MS}\n`);
    res.write(`event: snapshot\ndata: ${JSON.stringify({ role, services: store.list() })}\n\n`);

    const unsubscribe = subscribe((event) => {
      res.write(`id: ${event.id}\ndata: ${JSON.stringify({ ...event, role })}\n\n`);
    });
    const keepAlive = setInterval(() => res.write(': keep-alive\n\n'), KEEP_ALIVE_MS);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  router.get('/health', (_req, res) => {
    res.json({
      status: 'up',
      role,
      activeServices: store.list().length,
      peerReachable: peerSync.isPeerAlive(),
      eventSubscribers: subscriberCount(),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/services', (req, res) => {
    const query = req.query.q;
    const includeUnhealthy = req.query.includeUnhealthy === 'true';
    const services = query ? store.search(query) : store.list({ includeUnhealthy });
    res.json({ services, role });
  });

  router.get('/services/search', (req, res) => {
    const results = store.search(req.query.q);
    res.json({ services: results, role });
  });

  router.get('/services/:serviceId', (req, res) => {
    const service = store.find(req.params.serviceId);
    if (!service) {
      return res.status(404).json({ error: `Service '${req.params.serviceId}' not found` });
    }
    res.json({ service, role });
  });

  router.post('/register', (req, res) => {
    try {
      const record = store.register(req.body);
      peerSync.replicate('register', record);
      res.status(201).json({ service: record, role });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/deregister', (req, res) => {
    const { serviceId } = req.body ?? {};
    if (!serviceId) {
      return res.status(400).json({ error: 'serviceId is required' });
    }
    const removed = store.deregister(serviceId);
    if (!removed) {
      return res.status(404).json({ error: `Service '${serviceId}' not found` });
    }
    peerSync.replicate('deregister', { serviceId });
    res.json({ message: `${serviceId} deregistered`, role });
  });

  router.post('/heartbeat/:serviceId', (req, res) => {
    const record = store.heartbeat(req.params.serviceId);
    if (!record) {
      return res.status(404).json({ error: `Service '${req.params.serviceId}' not found — please re-register` });
    }
    res.json({ status: 'ok', lastHeartbeat: record.lastHeartbeat, role });
  });

  // Internal endpoint: the peer registry pushes changes here
  router.post('/sync', (req, res) => {
    const { action, payload } = req.body ?? {};
    try {
      if (action === 'register') {
        store.register(payload);
      } else if (action === 'deregister' && payload?.serviceId) {
        store.deregister(payload.serviceId);
      } else {
        return res.status(400).json({ error: 'Unsupported sync action' });
      }
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
    res.json({ status: 'ok' });
  });

  return router;
}
