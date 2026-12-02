const express = require('express');
const controller = require('../controllers/tutor/tutorController');
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requireRole } = require('../middlewares/rbacMiddleware');

const router = express.Router();
router.use(authenticateToken, requireRole(['tutor']));
router.get('/courses', controller.listCourses);
router.post('/courses', controller.createCourse);
router.patch('/courses/:courseId', controller.updateCourse);
router.delete('/courses/:courseId', controller.deleteCourse);
router.get('/students', controller.listStudents);
router.post('/enrollments/:enrollmentId/certificate', controller.initiateCertificate);

module.exports = router;
