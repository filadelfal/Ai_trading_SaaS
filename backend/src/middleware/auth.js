/**
 * User Routes - Authentication & Profile Management
 */
const express = require('express');
const router = express.Router();
const { body, query, validationResult } = require('express-validator');
const userController = require('../controllers/userController');
const { authenticate, authorize } = require('../middleware/auth');
const { rateLimiter } = require('../middleware/rateLimiter');
const { validateRequest } = require('../middleware/validation');

// Validation rules
const userValidation = {
    register: [
        body('email')
            .isEmail()
            .normalizeEmail()
            .withMessage('Valid email is required'),
        body('password')
            .isLength({ min: 8 })
            .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
            .withMessage('Password must contain at least one uppercase, one lowercase, one number, and one special character'),
        body('firstName')
            .isString()
            .isLength({ min: 2, max: 50 })
            .withMessage('First name must be between 2 and 50 characters'),
        body('lastName')
            .isString()
            .isLength({ min: 2, max: 50 })
            .withMessage('Last name must be between 2 and 50 characters'),
        body('phoneNumber')
            .optional()
            .isMobilePhone()
            .withMessage('Valid phone number is required'),
        body('referralCode')
            .optional()
            .isString()
            .withMessage('Invalid referral code')
    ],
    login: [
        body('email')
            .isEmail()
            .normalizeEmail()
            .withMessage('Valid email is required'),
        body('password')
            .notEmpty()
            .withMessage('Password is required')
    ],
    updateProfile: [
        body('firstName')
            .optional()
            .isString()
            .isLength({ min: 2, max: 50 }),
        body('lastName')
            .optional()
            .isString()
            .isLength({ min: 2, max: 50 }),
        body('phoneNumber')
            .optional()
            .isMobilePhone(),
        body('settings')
            .optional()
            .isObject()
    ],
    changePassword: [
        body('currentPassword')
            .notEmpty()
            .withMessage('Current password is required'),
        body('newPassword')
            .isLength({ min: 8 })
            .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
            .withMessage('Password must contain at least one uppercase, one lowercase, one number, and one special character')
    ],
    forgotPassword: [
        body('email')
            .isEmail()
            .normalizeEmail()
            .withMessage('Valid email is required')
    ],
    resetPassword: [
        body('token')
            .notEmpty()
            .withMessage('Reset token is required'),
        body('newPassword')
            .isLength({ min: 8 })
            .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
            .withMessage('Password must contain at least one uppercase, one lowercase, one number, and one special character')
    ]
};

/**
 * @route   POST /api/users/register
 * @desc    Register new user
 * @access  Public
 */
router.post(
    '/register',
    rateLimiter({ windowMs: 60000, max: 5 }), // 5 registrations per minute
    userValidation.register,
    validateRequest,
    userController.register
);

/**
 * @route   POST /api/users/login
 * @desc    Login user
 * @access  Public
 */
router.post(
    '/login',
    rateLimiter({ windowMs: 60000, max: 10 }), // 10 attempts per minute
    userValidation.login,
    validateRequest,
    userController.login
);

/**
 * @route   POST /api/users/refresh-token
 * @desc    Refresh JWT token
 * @access  Public
 */
router.post(
    '/refresh-token',
    body('refreshToken').notEmpty(),
    validateRequest,
    userController.refreshToken
);

/**
 * @route   POST /api/users/logout
 * @desc    Logout user (invalidate token)
 * @access  Private
 */
router.post(
    '/logout',
    authenticate,
    async (req, res) => {
        // In production, add token to blacklist
        res.json({
            success: true,
            message: 'Logged out successfully'
        });
    }
);

/**
 * @route   GET /api/users/profile
 * @desc    Get user profile
 * @access  Private
 */
router.get(
    '/profile',
    authenticate,
    userController.getProfile
);

/**
 * @route   PUT /api/users/profile
 * @desc    Update user profile
 * @access  Private
 */
router.put(
    '/profile',
    authenticate,
    userValidation.updateProfile,
    validateRequest,
    userController.updateProfile
);

/**
 * @route   POST /api/users/change-password
 * @desc    Change user password
 * @access  Private
 */
router.post(
    '/change-password',
    authenticate,
    userValidation.changePassword,
    validateRequest,
    userController.changePassword
);

/**
 * @route   POST /api/users/forgot-password
 * @desc    Send password reset email
 * @access  Public
 */
router.post(
    '/forgot-password',
    rateLimiter({ windowMs: 60000, max: 3 }), // 3 requests per minute
    userValidation.forgotPassword,
    validateRequest,
    userController.forgotPassword
);

/**
 * @route   POST /api/users/reset-password
 * @desc    Reset password with token
 * @access  Public
 */
router.post(
    '/reset-password',
    rateLimiter({ windowMs: 60000, max: 3 }),
    userValidation.resetPassword,
    validateRequest,
    userController.resetPassword
);

/**
 * @route   GET /api/users/balance
 * @desc    Get user balance
 * @access  Private
 */
router.get(
    '/balance',
    authenticate,
    userController.getBalance
);

/**
 * @route   GET /api/users/api-keys
 * @desc    Get API keys
 * @access  Private
 */
router.get(
    '/api-keys',
    authenticate,
    userController.getApiKeys
);

/**
 * @route   POST /api/users/regenerate-api-keys
 * @desc    Regenerate API keys
 * @access  Private
 */
router.post(
    '/regenerate-api-keys',
    authenticate,
    userController.regenerateApiKeys
);

/**
 * @route   GET /api/users/verify-email/:token
 * @desc    Verify email address
 * @access  Public
 */
router.get(
    '/verify-email/:token',
    async (req, res) => {
        try {
            const { token } = req.params;
            const User = require('../models/User');
            
            const user = await User.findOne({
                emailVerificationToken: token,
                emailVerificationExpires: { $gt: Date.now() }
            });
            
            if (!user) {
                return res.status(400).json({
                    success: false,
                    error: 'Invalid or expired verification token'
                });
            }
            
            user.emailVerified = true;
            user.emailVerificationToken = undefined;
            user.emailVerificationExpires = undefined;
            await user.save();
            
            res.json({
                success: true,
                message: 'Email verified successfully'
            });
        } catch (error) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }
);

/**
 * @route   POST /api/users/resend-verification
 * @desc    Resend email verification
 * @access  Private
 */
router.post(
    '/resend-verification',
    authenticate,
    rateLimiter({ windowMs: 60000, max: 2 }),
    async (req, res) => {
        try {
            const user = await User.findById(req.user.id);
            
            if (user.emailVerified) {
                return res.status(400).json({
                    success: false,
                    error: 'Email already verified'
                });
            }
            
            const verifyToken = user.generateEmailVerificationToken();
            await user.save();
            
            // Send verification email
            const verifyUrl = `${process.env.FRONTEND_URL}/verify-email?token=${verifyToken}`;
            
            // TODO: Send email
            logger.info(`Verification URL: ${verifyUrl}`);
            
            res.json({
                success: true,
                message: 'Verification email sent'
            });
        } catch (error) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }
);

/**
 * @route   DELETE /api/users/account
 * @desc    Delete user account
 * @access  Private
 */
router.delete(
    '/account',
    authenticate,
    async (req, res) => {
        try {
            const User = require('../models/User');
            const Trade = require('../models/Trade');
            
            // Check for open positions
            const openPositions = await Trade.findOne({ 
                userId: req.user.id, 
                status: 'OPEN' 
            });
            
            if (openPositions) {
                return res.status(400).json({
                    success: false,
                    error: 'Close all positions before deleting account'
                });
            }
            
            // Delete user data
            await User.findByIdAndDelete(req.user.id);
            await Trade.deleteMany({ userId: req.user.id });
            
            res.json({
                success: true,
                message: 'Account deleted successfully'
            });
        } catch (error) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }
);

module.exports = router;