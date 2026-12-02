const { query } = require('../../config/db');
const CourseModel = require('../../models/CourseModel');
const { validateCourse } = require('../../validation/course');

async function listCourses(req, res) {
  return res.json({ courses: await CourseModel.listByTutor(req.user.id) });
}

async function createCourse(req, res) {
  const body = req.body || {};
  delete body.completionAt;
  const errors = validateCourse(body);
  if (errors.length) return res.status(400).json({ error: errors[0], details: errors });
  if (body.status === 'published') {
    return res.status(403).json({ error: 'Only administrators can publish courses to the public catalog.' });
  }
  const course = await CourseModel.create(req.user.id, { ...body, publiclyListed: false, adminCreated: false });
  return res.status(201).json({ course });
}

async function updateCourse(req, res) {
  const body = req.body || {};
  delete body.completionAt;
  const errors = validateCourse(body, true);
  if (errors.length) return res.status(400).json({ error: errors[0], details: errors });
  if (body.status !== undefined) {
    return res.status(403).json({ error: 'Only administrators can change course publication status.' });
  }
  const course = await CourseModel.updateWithFees(req.params.courseId, req.user.id, body);
  if (!course) return res.status(404).json({ error: 'Course not found.' });
  return res.json({ course });
}

async function deleteCourse(req, res) {
  const removed = await CourseModel.remove(req.params.courseId, req.user.id);
  if (!removed) return res.status(404).json({ error: 'Course not found.' });
  return res.status(204).end();
}

async function listStudents(req, res) {
  const result = await query(`
    SELECT e.id AS enrollment_id, e.status AS enrollment_status, e.enrolled_at, e.registration_number,
      c.id AS course_id, c.title AS course_title, c.start_date, c.end_date, c.completion_at, u.id AS student_id,
      u.full_name AS student_name, u.email AS student_email,
      (SELECT COUNT(*)::int FROM course_assignments a WHERE a.course_id = c.id) AS assignment_total,
      (SELECT COUNT(DISTINCT a.id)::int FROM course_assignments a JOIN course_assignment_submissions s
        ON s.assignment_id = a.id AND s.student_id = e.student_id WHERE a.course_id = c.id) AS assignments_submitted,
      (SELECT COUNT(*)::int FROM course_stream_schedule s WHERE s.course_id = c.id AND s.starts_at <= NOW()) AS stream_total,
      (SELECT COUNT(DISTINCT a.schedule_id)::int FROM course_live_attendance a
        WHERE a.course_id = c.id AND a.student_id = e.student_id) AS streams_attended,
      cert.id AS certificate_id, cert.certificate_number, cert.initiated_at
    FROM enrollments e
    JOIN courses c ON c.id = e.course_id
    JOIN users u ON u.id = e.student_id
    LEFT JOIN course_certificates cert ON cert.enrollment_id = e.id
    WHERE c.tutor_id = $1
    ORDER BY e.enrolled_at DESC
  `, [req.user.id]);
  return res.json({ students: result.rows });
}

async function initiateCertificate(req, res) {
  const enrollment = await query(
    `SELECT e.id, e.registration_number, c.title, c.completion_at, c.tutor_id
     FROM enrollments e JOIN courses c ON c.id = e.course_id
     WHERE e.id = $1 AND c.tutor_id = $2 AND e.status = 'completed'`,
    [req.params.enrollmentId, req.user.id]
  );
  if (!enrollment.rowCount) return res.status(404).json({ error: 'Completed enrollment not found.' });
  const completedAt = enrollment.rows[0].completion_at;
  if (!completedAt || Date.now() > new Date(completedAt).getTime() + 7 * 86400000) {
    return res.status(409).json({ error: 'Certificates can only be initiated within 7 days after course completion.' });
  }
  const number = `LISH-${enrollment.rows[0].registration_number || enrollment.rows[0].id.slice(0, 8)}`;
  const result = await query(
    `INSERT INTO course_certificates (enrollment_id, certificate_number, issued_by)
     VALUES ($1, $2, $3)
     ON CONFLICT (enrollment_id) DO UPDATE SET certificate_number = course_certificates.certificate_number
     RETURNING id, certificate_number, initiated_at`,
    [enrollment.rows[0].id, number, req.user.id]
  );
  return res.status(201).json({ certificate: result.rows[0] });
}

module.exports = { listCourses, createCourse, updateCourse, deleteCourse, listStudents, initiateCertificate };
