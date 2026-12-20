const express = require('express');
const controller = require('../controllers/admin/adminController');
const logsController = require('../controllers/admin/logAnalysisController');
const courseController = require('../controllers/admin/courseController');
const applicationController = require('../controllers/admin/applicationController');
const settingsController = require('../controllers/admin/settingsController');
const homepage = require('../controllers/homeContentController');
const supportController = require('../controllers/admin/supportController');
const financeController = require('../controllers/accountant/financeController');
const financePlanning = require('../controllers/accountant/financePlanningController');
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requireRole, requireAdminPermission, requireSuperAdmin } = require('../middlewares/rbacMiddleware');
const { authLimiter } = require('../middlewares/authLimiter');

// Import multer upload middleware
const upload = require('../middlewares/upload');

const router = express.Router();
router.use(authenticateToken, requireRole(['admin', 'support']));
router.get('/payment-reports', requireAdminPermission('payments'), financeController.reports);
router.get('/payments', requireAdminPermission('payments'), financeController.listPayments);
router.patch('/payments/:paymentId', requireAdminPermission('payments'), financeController.updatePayment);
router.post('/payments/:paymentId/retry', requireAdminPermission('payments'), financeController.allowRetry);
router.post('/payments/:paymentId/manual-retry', requireAdminPermission('payments'), financeController.manuallyAllowRetry);
router.get('/finance-planning', requireAdminPermission('payroll'), financePlanning.summary);
router.patch('/spending-requests/:requestId', requireAdminPermission('payroll'), financePlanning.decideSpending);
router.post('/payroll/:payrollId/approve', requireAdminPermission('payroll'), financePlanning.approvePayroll);
router.get('/payroll/document/:month', requireAdminPermission('payroll'), financePlanning.payrollDocument);
router.get('/metrics', controller.getMetrics);
router.get('/departments', controller.listDepartments);
router.post('/departments', requireAdminPermission('users'), controller.createDepartment);
router.delete('/departments/:departmentId', requireAdminPermission('users'), controller.deleteDepartment);
router.get('/support/conversations', requireAdminPermission('support'), supportController.listConversations);
router.get('/support/conversations/:conversationId', requireAdminPermission('support'), supportController.getConversation);
router.post('/support/conversations/:conversationId/replies', requireAdminPermission('support'), supportController.reply);
router.post('/support/conversations/:conversationId/close', requireAdminPermission('support'), supportController.closeConversation);
router.get('/users', requireAdminPermission('users'), controller.listUsers);
router.post('/users/authorization', requireAdminPermission('users'), authLimiter, controller.requestUserAuthorization);
router.post('/users', requireAdminPermission('users'), authLimiter, controller.createUser);
router.post('/users/:userId/admin-authorization', requireSuperAdmin, controller.requestAdminAuthorization);
router.patch('/users/:userId/role', requireSuperAdmin, controller.updateUserRole);
router.patch('/users/:userId/permissions', requireSuperAdmin, controller.updateAdminPermissions);
router.patch('/users/:userId', requireAdminPermission('users'), controller.updateUserManagement);
router.post('/users/:userId/force-password-reset', requireAdminPermission('users'), controller.forcePasswordReset);
router.get('/settings', requireAdminPermission('settings'), settingsController.getSettings);
router.put('/settings', requireAdminPermission('settings'), settingsController.updateSettings);
router.get('/homepage', requireAdminPermission('homepage'), homepage.getAdminHomepage);
router.put('/homepage', requireAdminPermission('homepage'), (req, res, next) => {
  upload.fields([
    { name: 'featureImage0', maxCount: 1 },
    { name: 'featureImage1', maxCount: 1 },
    { name: 'featureImage2', maxCount: 1 },
    { name: 'ctaImage', maxCount: 1 },
    { name: 'logoImage', maxCount: 1 },
  ])(req, res, error => {
    if (error) return next(error);
    return next();
  });
}, homepage.updateAdminHomepage);
router.get('/reviews', requireAdminPermission('homepage'), homepage.listReviews);
router.patch('/reviews/:reviewId', requireAdminPermission('homepage'), homepage.moderateReview);
router.get('/logs', requireAdminPermission('logs'), logsController.getLogs);
router.get('/courses', requireAdminPermission('courses'), courseController.listCourses);
router.post('/courses/:courseId/approve', requireAdminPermission('courses'), courseController.approveCourse);

// Added upload.single('image') to intercept the file before hitting the controller
router.post('/courses', requireAdminPermission('courses'), upload.single('image'), courseController.createCourse);
router.patch('/courses/:courseId', requireAdminPermission('courses'), upload.single('image'), courseController.updateCourse);

router.patch('/courses/:courseId/tutor', requireAdminPermission('courses'), courseController.assignTutor);
router.patch('/courses/:courseId/payment', requireAdminPermission('courses'), courseController.setPayment);
router.delete('/courses/:courseId', requireAdminPermission('courses'), courseController.deleteCourse);
router.get('/applications', requireAdminPermission('applications'), applicationController.listApplications);
router.patch('/applications/:applicationId/status', requireAdminPermission('applications'), applicationController.updateApplicationStatus);

module.exports = router;