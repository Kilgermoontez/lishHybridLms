const { query, pool } = require('../config/db');
const logger = require('../config/logger');

const handlers = new Map();

function register(type, handler) {
  handlers.set(type, handler);
}

async function enqueue(type, payload, execute = query) {
  const result = await execute(
    `INSERT INTO job_queue (job_type, payload)
     VALUES ($1, $2::jsonb) RETURNING id, job_type, status, created_at`,
    [type, JSON.stringify(payload)]
  );
  return result.rows[0];
}

async function claim(types) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT id, job_type, payload, attempts
       FROM job_queue
       WHERE status = 'pending' AND available_at <= NOW()
         AND job_type = ANY($1::text[]) AND attempts < 5
       ORDER BY available_at, created_at
       FOR UPDATE SKIP LOCKED LIMIT 1`,
      [types]
    );
    if (!result.rowCount) {
      await client.query('COMMIT');
      return null;
    }
    const job = result.rows[0];
    await client.query(
      `UPDATE job_queue SET status = 'processing', locked_at = NOW(),
         attempts = attempts + 1 WHERE id = $1`,
      [job.id]
    );
    await client.query('COMMIT');
    return job;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function complete(id) {
  await query(
    `UPDATE job_queue SET status = 'completed', completed_at = NOW(),
       last_error = NULL WHERE id = $1`,
    [id]
  );
}

async function fail(job, error) {
  const retryable = job.attempts < 4;
  await query(
    `UPDATE job_queue
     SET status = $2, locked_at = NULL,
       available_at = NOW() + INTERVAL '30 seconds' * POWER(2, attempts - 1),
       last_error = $3, completed_at = CASE WHEN $2 = 'failed' THEN NOW() ELSE NULL END
     WHERE id = $1`,
    [job.id, retryable ? 'pending' : 'failed', error.message.slice(0, 2000)]
  );
}

async function processNext() {
  const types = [...handlers.keys()];
  if (!types.length) return false;
  const job = await claim(types);
  if (!job) return false;
  try {
    await handlers.get(job.job_type)(job);
    await complete(job.id);
  } catch (error) {
    await fail(job, error);
    logger.error('background_job_failed', {
      jobId: job.id, jobType: job.job_type, attempt: job.attempts + 1, error: error.message,
    });
  }
  return true;
}

async function recoverStale() {
  await query(`
    UPDATE job_queue SET status = 'pending', locked_at = NULL, available_at = NOW()
    WHERE status = 'processing' AND locked_at < NOW() - INTERVAL '10 minutes';
    DELETE FROM job_queue
    WHERE status IN ('completed', 'failed') AND completed_at < NOW() - INTERVAL '30 days';
  `);
}

module.exports = { register, enqueue, processNext, recoverStale };
