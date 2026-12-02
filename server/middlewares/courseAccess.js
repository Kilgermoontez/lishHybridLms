const { query } = require('../config/db');

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function courseAccess(req, res, next) {
  if (!uuid.test(req.params.courseId)) return res.status(400).json({ error: 'Invalid course ID.' });
  const result = await query(
    `SELECT c.id, c.tutor_id, EXISTS (
       SELECT 1 FROM enrollments e WHERE e.course_id = c.id AND e.student_id = $2
         AND e.status IN ('active', 'completed')
     ) AS enrolled FROM courses c WHERE c.id = $1`, [req.params.courseId, req.user.id]
  );
  const course = result.rows[0];
  if (!course) return res.status(404).json({ error: 'Course not found.' });
  const tutor = req.user.role === 'tutor' && course.tutor_id === req.user.id;
  if (!tutor && !(req.user.role === 'student' && course.enrolled)) {
    return res.status(403).json({ error: 'You cannot access this course.' });
  }
  req.isCourseTutor = tutor;
  return next();
}

module.exports = { courseAccess, uuid };
