/**
 * Backtest Routes - Strategy Testing
 */
const express = require('express');
const router = express.Router();
const { body, query, param } = require('express-validator');
const backtestController = require('../controllers/backtestController');
const { authenticate } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validation');

// Validation rules
const backtestValidation = {
    run: [
        body('symbol')
            .isString()
            .notEmpty()
            .withMessage('Symbol is required'),
        body('startDate')
            .isISO8601()
            .withMessage('Invalid start date'),
        body('endDate')
            .isISO8601()
            .withMessage('Invalid end date'),
        body('initialCapital')
            .optional()
            .isFloat({ min: 100 })
            .withMessage('Initial capital must be at least 100'),
        body('riskPerTrade')
            .optional()
            .isFloat({ min: 0.01, max: 0.1 })
            .withMessage('Risk per trade must be between 1% and 10%')
    ],
    compare: [
        body('symbol')
            .isString()
            .notEmpty(),
        body('startDate')
            .isISO8601(),
        body('endDate')
            .isISO8601(),
        body('strategies')
            .isArray()
            .withMessage('Strategies must be an array')
    ]
};

/**
 * @route   POST /api/backtest/run
 * @desc    Run backtest
 * @access  Private
 */
router.post(
    '/run',
    authenticate,
    backtestValidation.run,
    validateRequest,
    backtestController.runBacktest
);

/**
 * @route   GET /api/backtest/:id/status
 * @desc    Get backtest status
 * @access  Private
 */
router.get(
    '/:id/status',
    authenticate,
    param('id').isMongoId(),
    validateRequest,
    backtestController.getStatus
);

/**
 * @route   GET /api/backtest/history
 * @desc    Get backtest history
 * @access  Private
 */
router.get(
    '/history',
    authenticate,
    backtestController.getHistory
);

/**
 * @route   POST /api/backtest/compare
 * @desc    Compare strategies
 * @access  Private
 */
router.post(
    '/compare',
    authenticate,
    backtestValidation.compare,
    validateRequest,
    backtestController.compareStrategies
);

/**
 * @route   DELETE /api/backtest/:id
 * @desc    Delete backtest
 * @access  Private
 */
router.delete(
    '/:id',
    authenticate,
    param('id').isMongoId(),
    validateRequest,
    backtestController.deleteBacktest
);

module.exports = router;