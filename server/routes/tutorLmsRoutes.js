const express = require('express');
const { 
  listClassesByTutor, getClassById, createClass, updateClass,
  getAssignmentsByClass, createAssignment, getAssignmentById,
  getSubmissionsByAssignment, gradeSubmission,
  getAttendanceByClass, getAtRiskStudents, getClassAnalytics,
  logActivity
} = require('../models/LmsModel');
const { authenticateToken } = require('../middlewares/authMiddleware');

const router = express.Router();

// Get all classes taught by tutor
router.get('/classes', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'tutor') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const classes = await listClassesByTutor(req.user.id);
    res.json(classes);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Create a new class
router.post('/classes', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'tutor') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const cls = await createClass(req.user.id, req.body);
    await logActivity(req.user.id, 'CREATE_CLASS', 'class', cls.id, { title: cls.title });
    
    res.status(201).json({ message: 'Class created successfully', class: cls });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get class details
router.get('/classes/:classId', authenticateToken, async (req, res) => {
  try {
    const cls = await getClassById(req.params.classId);
    
    if (!cls) {
      return res.status(404).json({ message: 'Class not found' });
    }

    // Verify ownership for tutors
    if (req.user.role === 'tutor' && cls.tutor_id !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    res.json(cls);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Update class
router.put('/classes/:classId', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'tutor') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const updated = await updateClass(req.params.classId, req.user.id, req.body);
    
    if (!updated) {
      return res.status(404).json({ message: 'Class not found or not authorized' });
    }

    await logActivity(req.user.id, 'UPDATE_CLASS', 'class', updated.id, { title: updated.title });
    res.json({ message: 'Class updated successfully', class: updated });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// View class attendance
router.get('/classes/:classId/attendance', authenticateToken, async (req, res) => {
  try {
    const cls = await getClassById(req.params.classId);
    
    if (!cls) {
      return res.status(404).json({ message: 'Class not found' });
    }

    // Verify ownership
    if (req.user.role === 'tutor' && cls.tutor_id !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const attendance = await getAttendanceByClass(req.params.classId);
    res.json(attendance);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// View class analytics
router.get('/classes/:classId/analytics', authenticateToken, async (req, res) => {
  try {
    const cls = await getClassById(req.params.classId);
    
    if (!cls) {
      return res.status(404).json({ message: 'Class not found' });
    }

    // Verify ownership
    if (req.user.role === 'tutor' && cls.tutor_id !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const analytics = await getClassAnalytics(req.params.classId);
    const atRiskStudents = await getAtRiskStudents(req.params.classId);
    
    res.json({ analytics, atRiskStudents });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Create assignment
router.post('/assignments', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'tutor') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    // Verify class ownership
    const cls = await getClassById(req.body.classId);
    if (!cls || cls.tutor_id !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const assignment = await createAssignment(req.body.classId, req.user.id, req.body);
    await logActivity(req.user.id, 'CREATE_ASSIGNMENT', 'assignment', assignment.id, { title: assignment.title });
    
    res.status(201).json({ message: 'Assignment created successfully', assignment });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get assignments for a class
router.get('/classes/:classId/assignments', authenticateToken, async (req, res) => {
  try {
    const cls = await getClassById(req.params.classId);
    
    if (!cls) {
      return res.status(404).json({ message: 'Class not found' });
    }

    // Verify ownership
    if (req.user.role === 'tutor' && cls.tutor_id !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const assignments = await getAssignmentsByClass(req.params.classId);
    res.json(assignments);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get submissions for an assignment
router.get('/assignments/:assignmentId/submissions', authenticateToken, async (req, res) => {
  try {
    const assignment = await getAssignmentById(req.params.assignmentId);
    
    if (!assignment) {
      return res.status(404).json({ message: 'Assignment not found' });
    }

    // Verify ownership
    if (req.user.role === 'tutor' && assignment.tutor_id !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const submissions = await getSubmissionsByAssignment(req.params.assignmentId);
    res.json(submissions);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Grade a submission
router.post('/submissions/:submissionId/grade', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'tutor') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const { classId, assignmentId, studentId } = req.body;
    const grade = await gradeSubmission(
      req.params.submissionId, 
      classId, 
      assignmentId, 
      studentId,
      { ...req.body, gradedBy: req.user.id }
    );

    await logActivity(req.user.id, 'GRADE_SUBMISSION', 'submission', req.params.submissionId, {
      studentId, assignmentId, points: req.body.pointsEarned
    });

    res.json({ message: 'Submission graded successfully', grade });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;

