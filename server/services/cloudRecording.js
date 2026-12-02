const { Storage } = require('@google-cloud/storage');
const { RtcTokenBuilder, RtcRole } = require('agora-access-token');
const { query } = require('../config/db');

const recorderUid = 4294967295;

function isConfigured() {
  return Boolean(process.env.AGORA_REST_CUSTOMER_ID && process.env.AGORA_REST_CUSTOMER_SECRET
    && process.env.GCS_RECORDING_BUCKET && process.env.GCS_RECORDING_ACCESS_KEY
    && process.env.GCS_RECORDING_SECRET_KEY && process.env.GOOGLE_APPLICATION_CREDENTIALS);
}

function bucket() {
  return new Storage().bucket(process.env.GCS_RECORDING_BUCKET);
}

async function checkBucket() {
  let metadata;
  try {
    [metadata] = await bucket().getMetadata();
  } catch (error) {
    if ([403, 404].includes(Number(error.code))) {
      const accessError = new Error('Cannot access the recording bucket. Check the bucket name and grant the server service account Storage Bucket Viewer on that bucket.');
      accessError.status = 503;
      throw accessError;
    }
    throw error;
  }
  const lifecycle = metadata.lifecycle?.rule || [];
  const hasExpiry = lifecycle.some(rule => {
    const condition = rule.condition || {};
    const allowed = Object.keys(condition).every(key => ['age', 'matchesPrefix'].includes(key));
    const prefixes = condition.matchesPrefix;
    return rule.action?.type === 'Delete' && Number(condition.age) === 7 && allowed
      && (!prefixes || prefixes.some(prefix => 'lishrecordings/'.startsWith(prefix)));
  });
  if (!hasExpiry || metadata.versioning?.enabled
    || Number(metadata.softDeletePolicy?.retentionDurationSeconds) !== 0
    || Number(metadata.retentionPolicy?.retentionPeriod || 0) > 0) {
    const error = new Error('Recording storage must have a seven-day deletion rule, versioning and soft delete disabled, and no retention lock.');
    error.status = 503;
    throw error;
  }
}

async function agora(path, body) {
  const credentials = Buffer.from(`${process.env.AGORA_REST_CUSTOMER_ID}:${process.env.AGORA_REST_CUSTOMER_SECRET}`).toString('base64');
  const response = await fetch(`https://api.agora.io/v1/apps/${process.env.AGORA_APP_ID}/cloud_recording/${path}`, {
    method: 'POST',
    headers: { Authorization: `Basic ${credentials}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    const reason = [detail.code, detail.reason].filter(Boolean).join(' ');
    const error = new Error(`Agora recording request failed (${response.status}${reason ? `: ${reason}` : ''}).`);
    if (detail.reason === 'allocate_timeout') {
      error.message = 'Agora could not allocate a recording resource. Enable Cloud Recording for this App ID in the Agora Console, then try again.';
      error.status = 502;
    }
    throw error;
  }
  return response.json();
}

async function start(courseId, channelName) {
  if (!isConfigured()) {
    const error = new Error('Cloud recording is not configured. Contact an administrator.');
    error.status = 503;
    throw error;
  }
  await checkBucket();
  const prefix = `lishrecordings/${channelName.replace(/-/g, '')}/`;
  const inserted = await query(
    `INSERT INTO course_recordings (course_id, channel_name, object_prefix)
     VALUES ($1, $2, $3) ON CONFLICT (channel_name) DO NOTHING RETURNING id`,
    [courseId, channelName, prefix]
  );
  if (!inserted.rowCount) {
    const current = await query('SELECT status FROM course_recordings WHERE channel_name = $1', [channelName]);
    if (current.rows[0]?.status === 'recording') return;
    const error = new Error('Recording is already starting or has failed. Contact an administrator.');
    error.status = 409;
    throw error;
  }
  const id = inserted.rows[0].id;
  const uid = String(recorderUid);
  let resourceId;
  let sid;
  try {
    const acquired = await agora('acquire', { cname: channelName, uid, clientRequest: { resourceExpiredHour: 24 } });
    if (typeof acquired.resourceId !== 'string') throw new Error('Agora did not return a recording resource.');
    resourceId = acquired.resourceId;
    const token = RtcTokenBuilder.buildTokenWithUid(process.env.AGORA_APP_ID, process.env.AGORA_APP_CERTIFICATE,
      channelName, recorderUid, RtcRole.SUBSCRIBER, Math.floor(Date.now() / 1000) + 86400);
    const result = await agora(`resourceid/${encodeURIComponent(resourceId)}/mode/mix/start`, {
      cname: channelName, uid,
      clientRequest: {
        token, recordingConfig: { channelType: 1, streamTypes: 2, maxIdleTime: 120 },
        recordingFileConfig: { avFileType: ['hls', 'mp4'] },
        storageConfig: {
          vendor: 6, region: 0, bucket: process.env.GCS_RECORDING_BUCKET,
          accessKey: process.env.GCS_RECORDING_ACCESS_KEY, secretKey: process.env.GCS_RECORDING_SECRET_KEY,
          fileNamePrefix: ['lishrecordings', channelName.replace(/-/g, '')],
        },
      },
    });
    if (typeof result.sid !== 'string') throw new Error('Agora did not return a recording session.');
    sid = result.sid;
    await query("UPDATE course_recordings SET resource_id = $2, sid = $3, status = 'recording' WHERE id = $1", [id, resourceId, sid]);
  } catch (error) {
    if (resourceId && sid) {
      try { await agora(`resourceid/${encodeURIComponent(resourceId)}/sid/${encodeURIComponent(sid)}/mode/mix/stop`, { cname: channelName, uid, clientRequest: {} }); }
      catch (stopError) { require('../config/logger').error('recording_start_cleanup_failed', { recordingId: id, error: stopError.message }); }
    }
    await query("UPDATE course_recordings SET status = 'failed', last_error = $2 WHERE id = $1", [id, error.message.slice(0, 500)]);
    throw error;
  }
}

async function stop(channelName) {
  const result = await query(
    `UPDATE course_recordings SET status = 'stopping'
     WHERE channel_name = $1 AND status = 'recording' RETURNING *`, [channelName]
  );
  if (!result.rowCount) {
    const current = await query('SELECT status FROM course_recordings WHERE channel_name = $1', [channelName]);
    if (current.rows[0]?.status === 'ready') return;
    const error = new Error('Recording is not ready to stop. Please try again.');
    error.status = 409;
    throw error;
  }
  const recording = result.rows[0];
  try {
    const stopped = await agora(`resourceid/${encodeURIComponent(recording.resource_id)}/sid/${encodeURIComponent(recording.sid)}/mode/mix/stop`, {
      cname: channelName, uid: String(recorderUid), clientRequest: { async_stop: false },
    });
    const response = stopped.serverResponse;
    if (response?.uploadingStatus !== 'uploaded' || !Array.isArray(response.fileList)) {
      throw new Error('Agora has not confirmed that recording files were uploaded.');
    }
    const files = response.fileList
      .filter(file => typeof file.fileName === 'string' && file.fileName.endsWith('.mp4') && file.isPlayable)
      .map(file => file.fileName.startsWith(recording.object_prefix) ? file.fileName : `${recording.object_prefix}${file.fileName}`);
    if (!files.length || files.some(file => !file.startsWith(recording.object_prefix) || file.includes('..'))) {
      throw new Error('Agora did not return a playable recording.');
    }
    await query(
      `UPDATE course_recordings SET status = 'ready', files = $2::jsonb, ended_at = NOW()
       WHERE id = $1`, [recording.id, JSON.stringify(files)]
    );
  } catch (error) {
    await query("UPDATE course_recordings SET status = 'failed', ended_at = NOW(), last_error = $2 WHERE id = $1", [recording.id, error.message.slice(0, 500)]);
    throw error;
  }
}

async function signedUrl(name, expiresAt) {
  const expiration = Math.min(Date.now() + 60000, new Date(expiresAt).getTime());
  if (expiration <= Date.now()) throw new Error('Recording has expired.');
  const [url] = await bucket().file(name).getSignedUrl({ version: 'v4', action: 'read', expires: expiration });
  return url;
}

async function cleanupExpired() {
  if (!isConfigured()) return;
  const result = await query(
    "SELECT id, object_prefix FROM course_recordings WHERE status <> 'deleted' AND expires_at <= NOW() ORDER BY expires_at LIMIT 50"
  );
  for (const recording of result.rows) {
    await bucket().deleteFiles({ prefix: recording.object_prefix });
    await query("UPDATE course_recordings SET status = 'deleted', files = '[]'::jsonb WHERE id = $1", [recording.id]);
  }
}

module.exports = { isConfigured, start, stop, signedUrl, cleanupExpired };
