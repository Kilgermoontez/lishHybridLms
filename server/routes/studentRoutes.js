const express = require('express');
const controller = require('../controllers/student/studentController');
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requireRole } = require('../middlewares/rbacMiddleware');
const mpesaController = require('../controllers/student/mpesaController');
const homepage = require('../controllers/homeContentController');

const router = express.Router();
router.use(authenticateToken, requireRole(['student']));
router.get('/courses', controller.listCourses);
router.get('/learning', controller.listLearning);
router.get('/payments', controller.listPayments);
router.get('/reviews', homepage.listStudentReviews);
router.post('/reviews', homepage.submitReview);
router.get('/enrollments/:enrollmentId/certificate', controller.downloadCertificate);
router.post('/payments/:paymentId/stk', mpesaController.initiatePayment);
router.get('/payments/:paymentId/status', mpesaController.paymentStatus);

module.exports = router;
