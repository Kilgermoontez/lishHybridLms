const express = require('express');
const controller = require('../controllers/authController');
const { authenticateToken } = require('../middlewares/authMiddleware');
const { authLimiter } = require('../middlewares/authLimiter');

const router = express.Router();
router.post('/login', authLimiter, controller.login);
router.post('/login/verify-otp', authLimiter, controller.verifyLoginOtp);
router.get('/me', authenticateToken, controller.me);
router.post('/password/otp', authenticateToken, authLimiter, controller.requestPasswordChangeOtp);
router.patch('/password', authenticateToken, authLimiter, controller.changePassword);

// New public routes for the forgot password flow
router.post('/forgot-password', authLimiter, controller.forgotPassword);
router.post('/verify-reset-otp', authLimiter, controller.verifyResetOtp);
router.post('/reset-password', authLimiter, controller.resetPassword);

module.exports = router;