const express = require('express');
const { query } = require('../config/db');
const { authenticateToken } = require('../middlewares/authMiddleware');
const { courseAccess, uuid } = require('../middlewares/courseAccess');

const router = express.Router();
router.use(authenticateToken);
router.use('/:courseId', courseAccess);

router.get('/:courseId', async (req, res) => {
  const result = await query(
    `SELECT s.id, s.title, s.instructions, s.position, s.estimated_hours,
       p.completed_at FROM course_steps s
     LEFT JOIN course_step_progress p ON p.step_id = s.id AND p.student_id = $2
     WHERE s.course_id = $1 ORDER BY s.position, s.created_at, s.id`,
    [req.params.courseId, req.user.id]
  );
  return res.json({ steps: result.rows });
});

function stepInput(req) {
  const { title, instructions, position, estimatedHours } = req.body || {};
  if (typeof title !== 'string' || title.trim().length < 2 || title.trim().length > 160
    || typeof instructions !== 'string' || instructions.length > 10000
    || !Number.isInteger(Number(position)) || Number(position) < 1 || Number(position) > 1000
    || !Number.isFinite(Number(estimatedHours)) || Number(estimatedHours) <= 0 || Number(estimatedHours) > 10000) {
    return null;
  }
  return [title.trim(), instructions.trim(), Number(position), Number(estimatedHours)];
}

router.post('/:courseId', async (req, res) => {
  if (!req.isCourseTutor) return res.status(403).json({ error: 'Only the course tutor can edit learning steps.' });
  const values = stepInput(req);
  if (!values) return res.status(400).json({ error: 'Enter a title, learning instructions, a step number and estimated hours.' });
  const result = await query(
    `INSERT INTO course_steps (course_id, title, instructions, position, estimated_hours)
     VALUES ($1, $2, $3, $4, $5) RETURNING id, title, instructions, position, estimated_hours`,
    [req.params.courseId, ...values]
  );
  return res.status(201).json({ step: result.rows[0] });
});

router.patch('/:courseId/:stepId', async (req, res) => {
  if (!req.isCourseTutor) return res.status(403).json({ error: 'Only the course tutor can edit learning steps.' });
  if (!uuid.test(req.params.stepId)) return res.status(400).json({ error: 'Invalid learning step.' });
  const values = stepInput(req);
  if (!values) return res.status(400).json({ error: 'Enter a title, learning instructions, a step number and estimated hours.' });
  const result = await query(
    `UPDATE course_steps SET title = $3, instructions = $4, position = $5, estimated_hours = $6
     WHERE id = $1 AND course_id = $2 RETURNING id, title, instructions, position, estimated_hours`,
    [req.params.stepId, req.params.courseId, ...values]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Learning step not found.' });
  return res.json({ step: result.rows[0] });
});

router.delete('/:courseId/:stepId', async (req, res) => {
  if (!req.isCourseTutor) return res.status(403).json({ error: 'Only the course tutor can edit learning steps.' });
  if (!uuid.test(req.params.stepId)) return res.status(400).json({ error: 'Invalid learning step.' });
  const result = await query('DELETE FROM course_steps WHERE id = $1 AND course_id = $2 RETURNING id', [req.params.stepId, req.params.courseId]);
  if (!result.rowCount) return res.status(404).json({ error: 'Learning step not found.' });
  return res.status(204).end();
});

router.put('/:courseId/:stepId/progress', async (req, res) => {
  if (req.isCourseTutor) return res.status(403).json({ error: 'Only enrolled students can update progress.' });
  if (!uuid.test(req.params.stepId) || typeof req.body?.completed !== 'boolean') {
    return res.status(400).json({ error: 'Provide a valid step and completion status.' });
  }
  const step = await query('SELECT id FROM course_steps WHERE id = $1 AND course_id = $2', [req.params.stepId, req.params.courseId]);
  if (!step.rowCount) return res.status(404).json({ error: 'Learning step not found.' });
  if (req.body.completed) {
    await query('INSERT INTO course_step_progress (step_id, student_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.params.stepId, req.user.id]);
  } else {
    await query('DELETE FROM course_step_progress WHERE step_id = $1 AND student_id = $2', [req.params.stepId, req.user.id]);
  }
  return res.json({ completed: req.body.completed });
});

module.exports = router;
