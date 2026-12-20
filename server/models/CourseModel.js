const { query, pool } = require('../config/db');
const cache = require('../services/memoryCache');

const courseColumns = `
  c.id, c.tutor_id, u.full_name AS tutor_name, c.title, c.description,
  c.category, c.level, c.duration, c.start_date, c.end_date, c.application_deadline, c.completion_at, c.publicly_listed, c.delivery_mode, c.department,
  c.schedule, c.modules, c.price, c.content, c.status, c.image_url, c.payment_enabled,
  c.review_status, c.review_version, c.created_at, c.updated_at
`;

async function listPublished() {
  const result = await query(
    `SELECT c.id, c.tutor_id,
       CASE WHEN u.role = 'admin' THEN 'Lish Learning Hub' ELSE u.full_name END AS tutor_name,
       c.title, c.description,
       c.category, c.level, c.duration, c.start_date, c.end_date, c.application_deadline, c.completion_at, c.delivery_mode, c.department, c.schedule,
       c.modules, c.price, c.status, c.image_url, c.created_at, c.updated_at
     FROM courses c JOIN users u ON u.id = c.tutor_id
     WHERE c.status = 'published' AND c.publicly_listed = true AND c.review_status = 'approved'
       AND (c.application_deadline IS NULL OR c.application_deadline > NOW())
     ORDER BY c.created_at DESC`
  );
  return result.rows;
}

async function listAll() {
  const result = await query(
    `SELECT ${courseColumns} FROM courses c JOIN users u ON u.id = c.tutor_id
     ORDER BY c.created_at DESC`
  );
  return result.rows;
}

async function listByTutor(tutorId) {
  const result = await query(
    `SELECT c.id, c.tutor_id, u.full_name AS tutor_name, c.title, c.description,
       c.category, c.level, c.duration, c.start_date, c.end_date, c.application_deadline, c.completion_at, c.publicly_listed, c.delivery_mode, c.department,
       c.schedule, c.modules, c.price, c.content, c.image_url, c.auto_record, c.review_status, c.review_version,
       CASE WHEN c.publicly_listed THEN c.status ELSE 'draft' END AS status,
       c.created_at, c.updated_at
     FROM courses c JOIN users u ON u.id = c.tutor_id
     WHERE c.tutor_id = $1 ORDER BY c.created_at DESC`,
    [tutorId]
  );
  return result.rows;
}

async function create(tutorId, data) {
  const result = await query(
    `INSERT INTO courses
       (tutor_id, title, description, category, level, duration, start_date, end_date, application_deadline, completion_at, publicly_listed,
        delivery_mode, department, schedule, modules, price, content, status, image_url, review_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
     RETURNING id, tutor_id, title, description, category, level, duration, start_date, end_date, completion_at, publicly_listed,
       delivery_mode, department, schedule, modules, price, content, status, image_url, review_status, review_version, created_at, updated_at`,
    [tutorId, data.title.trim(), data.description || '', data.category || 'General',
      data.level || 'Beginner', data.duration || '6 months', data.startDate || null, data.endDate || null, data.applicationDeadline || null, data.completionAt || null, data.publiclyListed === true,
      data.deliveryMode || 'online', data.department || '', JSON.stringify(data.schedule || []),
      JSON.stringify(data.modules || []), data.price ?? 0, data.content || '',
      data.status === 'published' ? 'published' : 'draft', data.image_url || null,
      data.adminCreated ? 'approved' : 'pending']
  );
  cache.clear('public:courses');
  return result.rows[0];
}

async function update(id, tutorId, data, execute = query) {
  const result = await execute(
    `UPDATE courses SET
       title = COALESCE($3, title), description = COALESCE($4, description),
       category = COALESCE($5, category), level = COALESCE($6, level),
       duration = COALESCE($7, duration), start_date = COALESCE($16::date, start_date), end_date = COALESCE($17::date, end_date),
       application_deadline = COALESCE($18, application_deadline),
       completion_at = COALESCE($15, completion_at), price = COALESCE($8, price),
       content = COALESCE($9, content), status = 'draft', publicly_listed = false,
       review_status = 'pending', review_version = review_version + 1,
       delivery_mode = COALESCE($10, delivery_mode), department = COALESCE($11, department),
       schedule = COALESCE($12::jsonb, schedule), modules = COALESCE($13::jsonb, modules),
       image_url = COALESCE($14, image_url), updated_at = NOW()
     WHERE id = $1 AND tutor_id = $2
     RETURNING id, tutor_id, title, description, category, level, duration, start_date, end_date, completion_at, publicly_listed,
       delivery_mode, department, schedule, modules, price, content, status, image_url, review_status, review_version, created_at, updated_at`,
    [id, tutorId, data.title?.trim() || null, data.description ?? null, data.category ?? null,
      data.level ?? null, data.duration ?? null, data.price ?? null, data.content ?? null,
      data.deliveryMode ?? null, data.department ?? null,
      data.schedule === undefined ? null : JSON.stringify(data.schedule),
      data.modules === undefined ? null : JSON.stringify(data.modules),
      data.image_url ?? null, data.completionAt ?? null, data.startDate ?? null, data.endDate ?? null, data.applicationDeadline ?? null]
  );
  return result.rows[0] || null;
}

async function updateAny(id, data, execute = query) {
  const result = await execute(
    `UPDATE courses SET
       title = COALESCE($2, title), description = COALESCE($3, description),
       category = COALESCE($4, category), level = COALESCE($5, level),
       duration = COALESCE($6, duration), start_date = COALESCE($16::date, start_date), end_date = COALESCE($17::date, end_date),
       application_deadline = COALESCE($18, application_deadline),
       completion_at = COALESCE($15, completion_at), price = COALESCE($7, price),
       content = COALESCE($8, content), delivery_mode = COALESCE($10, delivery_mode),
       department = COALESCE($11, department), schedule = COALESCE($12::jsonb, schedule),
       modules = COALESCE($13::jsonb, modules), image_url = COALESCE($14, image_url),
       publicly_listed = CASE WHEN $9::text IS NULL THEN publicly_listed ELSE ($9 = 'published') END,
       status = COALESCE($9, status),
       review_version = CASE WHEN review_status = 'pending' THEN review_version + 1 ELSE review_version END,
       updated_at = NOW()
     WHERE id = $1 AND ($9::text IS DISTINCT FROM 'published' OR review_status = 'approved')
     RETURNING id, tutor_id, title, description, category, level, duration, start_date, end_date, completion_at, publicly_listed,
       delivery_mode, department, schedule, modules, price, content, status, image_url, review_status, review_version, created_at, updated_at`,
    [id, data.title?.trim() || null, data.description ?? null, data.category ?? null,
      data.level ?? null, data.duration ?? null, data.price ?? null, data.content ?? null,
      data.status ?? null, data.deliveryMode ?? null, data.department ?? null,
      data.schedule === undefined ? null : JSON.stringify(data.schedule),
      data.modules === undefined ? null : JSON.stringify(data.modules),
      data.image_url ?? null, data.completionAt ?? null, data.startDate ?? null, data.endDate ?? null, data.applicationDeadline ?? null]
  );
  if (!result.rowCount && data.status === 'published') {
    const existing = await execute('SELECT review_status FROM courses WHERE id = $1', [id]);
    if (existing.rowCount && existing.rows[0].review_status !== 'approved') {
      const error = new Error('Approve this suggested course before publishing it.');
      error.status = 409;
      throw error;
    }
  }
  return result.rows[0] || null;
}

async function approve(id, version) {
  const result = await query(
    `UPDATE courses SET review_status = 'approved', updated_at = NOW()
     WHERE id = $1 AND review_status = 'pending' AND status = 'draft' AND review_version = $2
     RETURNING id, review_status, review_version, status`, [id, version]
  );
  if (result.rows[0]) cache.clear('public:courses');
  return result.rows[0] || null;
}

async function updateWithFees(id, tutorId, data) {
  if (data.price === undefined) {
    return tutorId ? update(id, tutorId, data) : updateAny(id, data);
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const course = await client.query(
      'SELECT price FROM courses WHERE id = $1 AND ($2::uuid IS NULL OR tutor_id = $2) FOR UPDATE',
      [id, tutorId]
    );
    if (!course.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }
    if (Number(course.rows[0].price) !== Number(data.price)) {
      const outstanding = await client.query(
        `SELECT p.status, p.checkout_request_id, p.stk_initiating FROM payments p
         JOIN enrollments e ON e.student_id = p.student_id AND e.course_id = p.course_id
         WHERE p.course_id = $1 AND e.status = 'pending_payment'
           AND p.status IN ('pending', 'failed') FOR UPDATE OF p`,
        [id]
      );
      if (outstanding.rows.some(p => p.stk_initiating || (p.status === 'pending' && p.checkout_request_id))) {
        const error = new Error('A payment is in progress. Resolve it before changing this course fee.');
        error.status = 409;
        throw error;
      }
      if (outstanding.rowCount && Number(data.price) === 0) {
        const error = new Error('Resolve outstanding fees before setting this course price to zero.');
        error.status = 409;
        throw error;
      }
      await client.query(
        `UPDATE payments p SET amount = $2 FROM enrollments e
         WHERE p.course_id = $1 AND e.course_id = p.course_id AND e.student_id = p.student_id
           AND e.status = 'pending_payment' AND p.status IN ('pending', 'failed')`,
        [id, data.price]
      );
    }
    const execute = (sql, params) => client.query(sql, params);
    const updated = tutorId ? await update(id, tutorId, data, execute) : await updateAny(id, data, execute);
    await client.query('COMMIT');
    cache.clear('public:courses');
    return updated;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function remove(id, tutorId) {
  const result = await query('DELETE FROM courses WHERE id = $1 AND tutor_id = $2 RETURNING id', [id, tutorId]);
  if (result.rowCount) cache.clear('public:courses');
  return result.rowCount > 0;
}

async function removeAny(id) {
  const result = await query('DELETE FROM courses WHERE id = $1 RETURNING id', [id]);
  if (result.rowCount) cache.clear('public:courses');
  return result.rowCount > 0;
}

async function assignTutor(id, tutorId) {
  const result = await query(
    `UPDATE courses SET tutor_id = $2,
       review_version = CASE WHEN review_status = 'pending' THEN review_version + 1 ELSE review_version END,
       updated_at = NOW()
     WHERE id = $1 RETURNING id, tutor_id`,
    [id, tutorId]
  );
  if (result.rows[0]) cache.clear('public:courses');
  return result.rows[0] || null;
}

async function setPaymentEnabled(id, enabled) {
  const result = await query(
    `UPDATE courses SET payment_enabled = $2, updated_at = NOW()
     WHERE id = $1 AND ($2::boolean = false OR price > 0)
     RETURNING id, price, payment_enabled`,
    [id, enabled]
  );
  if (result.rowCount) {
    cache.clear('public:courses');
    return { course: result.rows[0] };
  }
  const exists = await query('SELECT 1 FROM courses WHERE id = $1', [id]);
  return { course: null, freeCourse: exists.rowCount > 0 };
}

module.exports = {
  listPublished, listAll, listByTutor, create, update, updateAny, remove, removeAny, assignTutor,
  setPaymentEnabled, updateWithFees, approve,
};