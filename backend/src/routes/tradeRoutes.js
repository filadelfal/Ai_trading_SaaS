/**
 * Trade Routes - Order Management API
 * Endpoints for trade execution, position management, and trade history
 */
const express = require('express');
const router = express.Router();
const { body, param, query, validationResult } = require('express-validator');
const tradeController = require('../controllers/tradeController');
const { authenticate, authorize } = require('../middleware/auth');
const { rateLimiter } = require('../middleware/rateLimiter');
const { validateRequest } = require('../middleware/validation');

// Validation rules
const tradeValidation = {
    execute: [
        body('symbol')
            .isString()
            .isLength({ min: 3, max: 10 })
            .matches(/^[A-Z0-9/]+$/)
            .withMessage('Invalid symbol format'),
        body('action')
            .isIn(['BUY', 'SELL'])
            .withMessage('Action must be BUY or SELL'),
        body('quantity')
            .isFloat({ min: 0.001 })
            .withMessage('Quantity must be positive number'),
        body('orderType')
            .optional()
            .isIn(['MARKET', 'LIMIT', 'STOP', 'STOP_LIMIT'])
            .withMessage('Invalid order type'),
        body('stopLoss')
            .optional()
            .isFloat({ min: 0 })
            .withMessage('Stop loss must be positive number'),
        body('takeProfit')
            .optional()
            .isFloat({ min: 0 })
            .withMessage('Take profit must be positive number'),
        body('leverage')
            .optional()
            .isInt({ min: 1, max: 100 })
            .withMessage('Leverage must be between 1 and 100')
    ],
    modify: [
        param('orderId')
            .isString()
            .notEmpty()
            .withMessage('Order ID is required'),
        body('stopLoss')
            .optional()
            .isFloat({ min: 0 })
            .withMessage('Stop loss must be positive number'),
        body('takeProfit')
            .optional()
            .isFloat({ min: 0 })
            .withMessage('Take profit must be positive number')
    ],
    close: [
        param('orderId')
            .isString()
            .notEmpty()
            .withMessage('Order ID is required')
    ],
    history: [
        query('limit')
            .optional()
            .isInt({ min: 1, max: 1000 })
            .withMessage('Limit must be between 1 and 1000'),
        query('offset')
            .optional()
            .isInt({ min: 0 })
            .withMessage('Offset must be non-negative'),
        query('symbol')
            .optional()
            .isString()
            .withMessage('Symbol must be a string'),
        query('status')
            .optional()
            .isIn(['OPEN', 'CLOSED', 'PENDING', 'CANCELLED'])
            .withMessage('Invalid status'),
        query('startDate')
            .optional()
            .isISO8601()
            .withMessage('Invalid start date'),
        query('endDate')
            .optional()
            .isISO8601()
            .withMessage('Invalid end date')
    ]
};

/**
 * @route   POST /api/trades/execute
 * @desc    Execute a new trade
 * @access  Private
 */
router.post(
    '/execute',
    authenticate,
    rateLimiter({ windowMs: 60000, max: 10 }), // 10 trades per minute
    tradeValidation.execute,
    validateRequest,
    tradeController.executeTrade
);

/**
 * @route   POST /api/trades/close/:orderId
 * @desc    Close an existing position
 * @access  Private
 */
router.post(
    '/close/:orderId',
    authenticate,
    tradeValidation.close,
    validateRequest,
    tradeController.closePosition
);

/**
 * @route   POST /api/trades/close-all
 * @desc    Close all open positions
 * @access  Private
 */
router.post(
    '/close-all',
    authenticate,
    rateLimiter({ windowMs: 60000, max: 5 }), // 5 times per minute
    tradeController.closeAllPositions
);

/**
 * @route   PUT /api/trades/:orderId
 * @desc    Modify position (SL/TP)
 * @access  Private
 */
router.put(
    '/:orderId',
    authenticate,
    tradeValidation.modify,
    validateRequest,
    tradeController.modifyPosition
);

/**
 * @route   GET /api/trades/positions
 * @desc    Get all open positions
 * @access  Private
 */
router.get(
    '/positions',
    authenticate,
    tradeController.getOpenPositions
);

/**
 * @route   GET /api/trades/history
 * @desc    Get trade history with pagination
 * @access  Private
 */
router.get(
    '/history',
    authenticate,
    tradeValidation.history,
    validateRequest,
    tradeController.getTradeHistory
);

/**
 * @route   GET /api/trades/stats
 * @desc    Get trade statistics
 * @access  Private
 */
router.get(
    '/stats',
    authenticate,
    tradeController.getTradeStats
);

/**
 * @route   GET /api/trades/:orderId
 * @desc    Get specific trade details
 * @access  Private
 */
router.get(
    '/:orderId',
    authenticate,
    param('orderId').isString().notEmpty(),
    validateRequest,
    async (req, res) => {
        try {
            const trade = await Trade.findOne({ 
                orderId: req.params.orderId, 
                userId: req.user.id 
            });
            
            if (!trade) {
                return res.status(404).json({
                    success: false,
                    error: 'Trade not found'
                });
            }
            
            res.json({
                success: true,
                trade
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
 * @route   GET /api/trades/export/csv
 * @desc    Export trade history as CSV
 * @access  Private
 */
router.get(
    '/export/csv',
    authenticate,
    async (req, res) => {
        try {
            const trades = await Trade.find({ userId: req.user.id })
                .sort({ openedAt: -1 });
            
            const csv = convertToCSV(trades);
            
            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', 'attachment; filename=trades.csv');
            res.send(csv);
        } catch (error) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }
);

function convertToCSV(trades) {
    const headers = ['Order ID', 'Symbol', 'Action', 'Quantity', 'Entry Price', 'Exit Price', 'PnL', 'Status', 'Date'];
    const rows = trades.map(t => [
        t.orderId,
        t.symbol,
        t.action,
        t.quantity,
        t.entryPrice,
        t.exitPrice || '-',
        t.pnl || 0,
        t.status,
        t.openedAt.toISOString()
    ]);
    
    return [headers, ...rows].map(row => row.join(',')).join('\n');
}

module.exports = router;