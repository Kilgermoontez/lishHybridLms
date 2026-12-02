const test = require('node:test');
const assert = require('node:assert/strict');
const { Storage } = require('@google-cloud/storage');
const db = require('../config/db');

test('recording checks storage policy, publishes only confirmed uploads and expires playback', async t => {
  const keys = ['AGORA_APP_ID', 'AGORA_APP_CERTIFICATE', 'AGORA_REST_CUSTOMER_ID', 'AGORA_REST_CUSTOMER_SECRET',
    'GCS_RECORDING_BUCKET', 'GCS_RECORDING_ACCESS_KEY', 'GCS_RECORDING_SECRET_KEY', 'GOOGLE_APPLICATION_CREDENTIALS'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  t.after(() => keys.forEach(key => { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }));
  for (const key of keys) process.env[key] = key.startsWith('AGORA_APP_') ? 'a'.repeat(32) : 'test';

  const metadata = { lifecycle: { rule: [{ action: { type: 'Delete' }, condition: { age: 7, matchesPrefix: ['lishrecordings/'] } }] }, softDeletePolicy: { retentionDurationSeconds: '0' } };
  const deleted = [];
  let metadataError;
  t.mock.method(Storage.prototype, 'bucket', () => ({
    getMetadata: async () => {
      if (metadataError) throw metadataError;
      return [metadata];
    },
    deleteFiles: async options => deleted.push(options.prefix),
    file: () => ({ getSignedUrl: async () => ['https://example.test/recording'] }),
  }));
  const writes = [];
  let uploaded = true;
  t.mock.method(global, 'fetch', async url => ({
    ok: true,
    json: async () => url.endsWith('/acquire') ? { resourceId: 'resource' }
      : url.endsWith('/start') ? { sid: 'session' }
        : { serverResponse: uploaded ? { uploadingStatus: 'uploaded', fileList: [{ fileName: 'video.mp4', isPlayable: true }] } : { uploadingStatus: 'backuped' } },
  }));
  t.mock.method(db, 'query', async (sql, params) => {
    writes.push({ sql, params });
    if (sql.includes('INSERT INTO course_recordings')) return { rows: [{ id: 'recording' }], rowCount: 1 };
    if (sql.includes("SET status = 'stopping'")) return { rows: [{ id: 'recording', resource_id: 'resource', sid: 'session', object_prefix: 'lishrecordings/channel/' }], rowCount: 1 };
    if (sql.includes('SELECT id, object_prefix')) return { rows: [{ id: 'recording', object_prefix: 'lishrecordings/channel/' }], rowCount: 1 };
    return { rows: [], rowCount: 1 };
  });
  const recording = require('../services/cloudRecording');
  await recording.start('course', 'channel');
  assert.ok(writes.some(item => item.sql.includes("status = 'recording'")));
  await recording.stop('channel');
  const ready = writes.find(item => item.sql.includes("status = 'ready'"));
  assert.deepEqual(JSON.parse(ready.params[1]), ['lishrecordings/channel/video.mp4']);
  uploaded = false;
  await assert.rejects(recording.stop('channel'), /not confirmed/);
  assert.ok(writes.some(item => item.sql.includes("status = 'failed'")));
  await assert.rejects(recording.signedUrl('video.mp4', new Date(Date.now() - 1)), /expired/);
  assert.equal(await recording.signedUrl('video.mp4', new Date(Date.now() + 10000)), 'https://example.test/recording');
  await recording.cleanupExpired();
  assert.deepEqual(deleted, ['lishrecordings/channel/']);
  assert.ok(writes.some(item => item.sql.includes("status = 'deleted'")));
  metadata.versioning = { enabled: true };
  await assert.rejects(recording.start('course', 'channel'), /versioning and soft delete disabled/);
  metadataError = Object.assign(new Error('Sensitive provider error'), { code: 403 });
  await assert.rejects(recording.start('course', 'channel'), error =>
    error.status === 503 && /Storage Bucket Viewer/.test(error.message) && !error.message.includes('Sensitive'));
  metadataError = Object.assign(new Error('Bucket not found'), { code: 404 });
  await assert.rejects(recording.start('course', 'channel'), /Check the bucket name/);
});
