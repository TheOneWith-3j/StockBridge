// Publish/subscribe channel for catalog changes. The store publishes an event
// whenever a service joins, leaves or changes health; subscribers (the SSE
// stream in routes.js) receive every event in order.

const subscribers = new Set();
let sequence = 0;

export const EventType = Object.freeze({
  REGISTERED: 'service.registered',
  DEREGISTERED: 'service.deregistered',
  UNHEALTHY: 'service.unhealthy',
  HEALTHY: 'service.healthy',
  EVICTED: 'service.evicted',
});

export function publish(type, serviceId, service = null) {
  const event = {
    id: ++sequence,
    type,
    serviceId,
    service,
    at: new Date().toISOString(),
  };

  for (const listener of subscribers) {
    try {
      listener(event);
    } catch (err) {
      console.error(`[registry] Event subscriber failed: ${err.message}`);
    }
  }
  return event;
}

export function subscribe(listener) {
  subscribers.add(listener);
  return () => subscribers.delete(listener);
}

export function subscriberCount() {
  return subscribers.size;
}
