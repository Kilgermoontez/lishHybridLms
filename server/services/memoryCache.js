const values = new Map();
const loads = new Map();

async function get(key, ttlMs, loader) {
  const now = Date.now();
  const cached = values.get(key);
  if (cached && cached.expiresAt > now) return cached.value;
  if (loads.has(key)) return loads.get(key);
  const loading = Promise.resolve()
    .then(loader)
    .then(value => {
      values.set(key, { value, expiresAt: now + ttlMs });
      return value;
    })
    .finally(() => loads.delete(key));
  loads.set(key, loading);
  return loading;
}

function clear(key) {
  values.delete(key);
}

module.exports = { get, clear };
