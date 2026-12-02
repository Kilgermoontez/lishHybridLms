const { query } = require('../../config/db');
const CourseModel = require('../../models/CourseModel');
const PaymentModel = require('../../models/PaymentModel');
const { generateCertificate } = require('../../services/certificatePdf');

async function listCourses(_req, res) {
  return res.json({ courses: await CourseModel.listPublished() });
}

async function listLearning(req, res) {
  const result = await query(`
    SELECT e.id AS enrollment_id, e.status AS enrollment_status, e.enrolled_at, e.registration_number,
      c.id AS course_id, c.title, c.description, c.category, c.level, c.duration, c.start_date, c.end_date, c.completion_at, c.price,
      (SELECT COUNT(*)::int FROM course_assignments a WHERE a.course_id = c.id) AS assignment_total,
      (SELECT COUNT(DISTINCT a.id)::int FROM course_assignments a JOIN course_assignment_submissions s
        ON s.assignment_id = a.id AND s.student_id = e.student_id WHERE a.course_id = c.id) AS assignments_submitted,
      (SELECT COUNT(*)::int FROM course_stream_schedule cs WHERE cs.course_id = c.id AND cs.starts_at <= NOW()) AS stream_total,
      (SELECT COUNT(DISTINCT la.schedule_id)::int FROM course_live_attendance la
        WHERE la.course_id = c.id AND la.student_id = e.student_id) AS streams_attended,
      cert.id AS certificate_id, cert.certificate_number, cert.initiated_at,
      CASE WHEN e.status = 'pending_payment' THEN '' ELSE c.content END AS content,
      CASE WHEN e.status = 'pending_payment' THEN '[]'::jsonb ELSE c.schedule END AS schedule,
      (SELECT p.id FROM payments p WHERE p.student_id = e.student_id AND p.course_id = e.course_id
         AND p.status <> 'paid' ORDER BY p.created_at DESC LIMIT 1) AS payment_id,
      (SELECT p.amount FROM payments p WHERE p.student_id = e.student_id AND p.course_id = e.course_id
         AND p.status <> 'paid' ORDER BY p.created_at DESC LIMIT 1) AS payment_amount,
      c.payment_enabled AS payment_open,
      CASE WHEN u.role = 'admin' THEN 'Lish Learning Hub' ELSE u.full_name END AS tutor_name
    FROM enrollments e
    JOIN courses c ON c.id = e.course_id
    JOIN users u ON u.id = c.tutor_id
    LEFT JOIN course_certificates cert ON cert.enrollment_id = e.id
    WHERE e.student_id = $1 AND e.status IN ('active', 'completed', 'pending_payment')
    ORDER BY e.enrolled_at DESC
  `, [req.user.id]);
  return res.json({ enrollments: result.rows });
}

async function listPayments(req, res) {
  return res.json({ payments: await PaymentModel.listByStudent(req.user.id) });
}

async function downloadCertificate(req, res) {
  const result = await query(
    `SELECT u.full_name, c.title, c.completion_at, cert.certificate_number
     FROM course_certificates cert JOIN enrollments e ON e.id = cert.enrollment_id
     JOIN users u ON u.id = e.student_id JOIN courses c ON c.id = e.course_id
     WHERE cert.enrollment_id = $1 AND e.student_id = $2`,
    [req.params.enrollmentId, req.user.id]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Certificate not found.' });
  const certificate = result.rows[0];
  const pdf = generateCertificate({
    studentName: certificate.full_name,
    courseTitle: certificate.title,
    certificateNumber: certificate.certificate_number,
    completedAt: certificate.completion_at,
  });
  res.type('application/pdf');
  res.attachment(`${certificate.certificate_number}.pdf`);
  return res.send(pdf);
}

module.exports = { listCourses, listLearning, listPayments, downloadCertificate };
