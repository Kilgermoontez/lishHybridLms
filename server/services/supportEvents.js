const { Client } = require('pg');
const { EventEmitter } = require('events');
const logger = require('../config/logger');

const events = new EventEmitter();
events.setMaxListeners(0);

let client = null;
let reconnectTimer = null;
let stopping = false;

function emit(payload) {
  if (!payload?.conversationId) return;
  events.emit(payload.conversationId, payload);
}

async function connect() {
  if (stopping || client) return;
  const next = new Client({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
    keepAlive: true,
  });
  next.on('notification', notification => {
    try {
      emit(JSON.parse(notification.payload));
    } catch (error) {
      logger.warn('support_event_invalid_payload', { error: error.message });
    }
  });
  next.on('error', error => {
    logger.error('support_event_listener_failed', { error: error.message });
    client = null;
    next.end().catch(() => {});
    scheduleReconnect();
  });
  try {
    await next.connect();
    await next.query('LISTEN support_updates');
    client = next;
  } catch (error) {
    logger.error('support_event_listener_connect_failed', { error: error.message });
    next.end().catch(() => {});
    scheduleReconnect();
  }
}

function scheduleReconnect() {
  if (stopping || reconnectTimer) return;
  reconnectTimer = setTimeout(async () => {
    reconnectTimer = null;
    await connect();
  }, 3000);
}

function start() {
  stopping = false;
  connect();
}

async function stop() {
  stopping = true;
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
  if (client) {
    const current = client;
    client = null;
    await current.end().catch(() => {});
  }
}

function subscribe(conversationId, listener) {
  events.on(conversationId, listener);
  return () => events.off(conversationId, listener);
}

module.exports = { start, stop, subscribe };
