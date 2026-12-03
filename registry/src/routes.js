import { Router } from 'express';
import * as store from './store.js';

export function createRouter({ role, peerSync }) {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      status: 'up',
      role,
      activeServices: store.list().length,
      peerReachable: peerSync.isPeerAlive(),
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
