/**
 * Payment Routes - Subscriptions & Billing
 */
const express = require('express');
const router = express.Router();
const { body, query } = require('express-validator');
const paymentController = require('../controllers/paymentController');
const { authenticate } = require('../middleware/auth');
const { rateLimiter } = require('../middleware/rateLimiter');
const { validateRequest } = require('../middleware/validation');

// Validation rules
const paymentValidation = {
    createCheckout: [
        body('plan')
            .isIn(['pro', 'enterprise'])
            .withMessage('Invalid plan'),
        body('paymentMethod')
            .optional()
            .isIn(['stripe', 'paystack'])
            .withMessage('Invalid payment method'),
        body('successUrl')
            .optional()
            .isURL()
            .withMessage('Invalid success URL'),
        body('cancelUrl')
            .optional()
            .isURL()
            .withMessage('Invalid cancel URL')
    ],
    verifyPayment: [
        query('reference')
            .notEmpty()
            .withMessage('Reference is required'),
        query('paymentMethod')
            .optional()
            .isIn(['stripe', 'paystack'])
    ]
};

/**
 * @route   POST /api/payments/create-checkout
 * @desc    Create checkout session
 * @access  Private
 */
router.post(
    '/create-checkout',
    authenticate,
    paymentValidation.createCheckout,
    validateRequest,
    paymentController.createCheckout
);

/**
 * @route   GET /api/payments/verify
 * @desc    Verify payment
 * @access  Public
 */
router.get(
    '/verify',
    paymentValidation.verifyPayment,
    validateRequest,
    paymentController.verifyPayment
);

/**
 * @route   POST /api/payments/cancel-subscription
 * @desc    Cancel subscription
 * @access  Private
 */
router.post(
    '/cancel-subscription',
    authenticate,
    paymentController.cancelSubscription
);

/**
 * @route   GET /api/payments/subscription
 * @desc    Get subscription details
 * @access  Private
 */
router.get(
    '/subscription',
    authenticate,
    paymentController.getSubscription
);

/**
 * @route   GET /api/payments/history
 * @desc    Get billing history
 * @access  Private
 */
router.get(
    '/history',
    authenticate,
    paymentController.getBillingHistory
);

/**
 * @route   GET /api/payments/portal
 * @desc    Get customer portal URL
 * @access  Private
 */
router.get(
    '/portal',
    authenticate,
    paymentController.getCustomerPortal
);

/**
 * @route   POST /api/payments/webhook/stripe
 * @desc    Stripe webhook
 * @access  Public
 */
router.post(
    '/webhook/stripe',
    express.raw({ type: 'application/json' }),
    paymentController.stripeWebhook
);

/**
 * @route   POST /api/payments/webhook/paystack
 * @desc    Paystack webhook
 * @access  Public
 */
router.post(
    '/webhook/paystack',
    paymentController.paystackWebhook
);

module.exports = router;