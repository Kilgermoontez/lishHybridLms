const express = require('express');
const controller = require('../controllers/accountant/financeController');
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requireRole } = require('../middlewares/rbacMiddleware');
const planning = require('../controllers/accountant/financePlanningController');

const router = express.Router();
router.use(authenticateToken, requireRole(['accountant']));
router.get('/payments', controller.listPayments);
router.get('/payment-reports', controller.reports);
router.post('/payments', controller.createPayment);
router.patch('/payments/:paymentId', controller.updatePayment);
router.post('/payments/:paymentId/retry', controller.allowRetry);
router.post('/payments/:paymentId/manual-retry', controller.manuallyAllowRetry);
router.get('/planning', planning.summary);
router.post('/payroll', planning.planPayroll);
router.post('/payroll/:payrollId/initiate', planning.initiatePayroll);
router.post('/payroll/:payrollId/complete', planning.completePayroll);
router.get('/payroll/document/:month', planning.payrollDocument);
router.post('/spending-requests', planning.requestSpending);
router.post('/spending-requests/:requestId/pay', planning.paySpending);

module.exports = router;
