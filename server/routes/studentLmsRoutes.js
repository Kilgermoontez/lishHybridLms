const express = require('express');
const { 
  listStudentClasses, getClassById, getStudentAttendance,
  getAssignmentsByClass, submitAssignment,
  getStudentGrades, updateStudentAnalytics,
  logActivity, getUserActivityLogs
} = require('../models/LmsModel');
const { authenticateToken } = require('../middlewares/authMiddleware');

const router = express.Router();

// Get all classes enrolled by student
router.get('/classes', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const classes = await listStudentClasses(req.user.id);
    res.json(classes);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// View class details
router.get('/classes/:classId', authenticateToken, async (req, res) => {
  try {
    const cls = await getClassById(req.params.classId);
    
    if (!cls) {
      return res.status(404).json({ message: 'Class not found' });
    }

    res.json(cls);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// View personal attendance records
router.get('/attendance', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const { classId } = req.query;
    const attendance = await getStudentAttendance(req.user.id, classId || null);
    
    res.json(attendance);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// View personal assignments
router.get('/assignments', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const { classId } = req.query;
    const classes = await listStudentClasses(req.user.id);
    
    // Get assignments for enrolled classes
    let allAssignments = [];
    for (const cls of classes) {
      if (!classId || cls.id == classId) {
        const assignments = await getAssignmentsByClass(cls.id);
        allAssignments = allAssignments.concat(
          assignments.map(a => ({ ...a, className: cls.title }))
        );
      }
    }

    res.json(allAssignments);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Submit assignment
router.post('/submissions', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const { assignmentId } = req.body;
    const submission = await submitAssignment(assignmentId, req.user.id, req.body);
    
    await logActivity(req.user.id, 'SUBMIT_ASSIGNMENT', 'submission', submission.id, {
      assignmentId
    });

    res.status(201).json({ message: 'Assignment submitted successfully', submission });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// View grades
router.get('/grades', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const { classId } = req.query;
    const grades = await getStudentGrades(req.user.id, classId || null);
    
    res.json(grades);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// View personal analytics
router.get('/analytics', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const { classId } = req.query;
    
    if (!classId) {
      return res.status(400).json({ message: 'classId is required' });
    }

    const analytics = await updateStudentAnalytics(req.user.id, classId);
    res.json(analytics);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// View activity history
router.get('/activity-logs', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const { limit = 50, offset = 0 } = req.query;
    const logs = await getUserActivityLogs(req.user.id, limit, offset);
    
    res.json({ logs, limit, offset });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;

