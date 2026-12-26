const EventEmitter = require('node:events');

const verificationEvents = new EventEmitter();
verificationEvents.setMaxListeners(100);

/**
 * Emit a live verification lifecycle event to subscribed SSE clients.
 */
function publishVerificationEvent(verificationId, eventType, payload = {}) {
  if (!verificationId) return;
  verificationEvents.emit(`case:${verificationId}`, {
    verificationId,
    eventType,
    timestamp: new Date().toISOString(),
    ...payload,
  });
}

function subscribeVerificationEvents(verificationId, handler) {
  const channel = `case:${verificationId}`;
  verificationEvents.on(channel, handler);
  return () => verificationEvents.off(channel, handler);
}

module.exports = {
  publishVerificationEvent,
  subscribeVerificationEvents,
};
