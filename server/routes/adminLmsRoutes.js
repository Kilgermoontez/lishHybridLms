const express = require('express');
const { 
  listClassesByTutor, getClassAnalytics, getAtRiskStudents,
  logActivity, getUserActivityLogs
} = require('../models/LmsModel');
const { list: listUsers, findById: findUserById } = require('../models/UserModel');
const { authenticateToken } = require('../middlewares/authMiddleware');

const router = express.Router();

// Admin Dashboard Analytics
router.get('/dashboard/analytics', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const users = await listUsers();
    const tutors = users.filter(u => u.role === 'tutor');
    const students = users.filter(u => u.role === 'student');
    const accountants = users.filter(u => u.role === 'accountant');

    res.json({
      totalUsers: users.length,
      totalTutors: tutors.length,
      totalStudents: students.length,
      totalAccountants: accountants.length,
      systemHealth: {
        activeUsers: users.filter(u => u.is_active).length,
        inactiveUsers: users.filter(u => !u.is_active).length
      }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// View all system activity logs
router.get('/activity-logs', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const { limit = 100, offset = 0 } = req.query;
    const logs = await getUserActivityLogs(null, limit, offset);
    
    res.json({ logs, limit, offset });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// View all classes and their analytics
router.get('/classes/analytics', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    // Get all tutors and their classes
    const users = await listUsers();
    const tutors = users.filter(u => u.role === 'tutor');

    const classesWithAnalytics = [];
    for (const tutor of tutors) {
      const classes = await listClassesByTutor(tutor.id);
      for (const cls of classes) {
        const analytics = await getClassAnalytics(cls.id);
        classesWithAnalytics.push({ ...cls, analytics });
      }
    }

    res.json(classesWithAnalytics);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// View system usage statistics
router.get('/system/stats', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const users = await listUsers();
    
    res.json({
      timestamp: new Date(),
      totalUsers: users.length,
      usersByRole: {
        admin: users.filter(u => u.role === 'admin').length,
        tutor: users.filter(u => u.role === 'tutor').length,
        student: users.filter(u => u.role === 'student').length,
        accountant: users.filter(u => u.role === 'accountant').length
      },
      activeUsers: users.filter(u => u.is_active).length,
      mustResetPassword: users.filter(u => u.must_reset_password).length
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;

