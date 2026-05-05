/**
 * Request Validation Middleware
 * Validates and sanitizes incoming request data
 */
const { validationResult, matchedData } = require('express-validator');
const { logger } = require('../utils/logger');

/**
 * Validate request using express-validator
 */
const validateRequest = (req, res, next) => {
    const errors = validationResult(req);
    
    if (!errors.isEmpty()) {
        const formattedErrors = errors.array().map(err => ({
            field: err.param,
            message: err.msg,
            value: err.value
        }));
        
        return res.status(400).json({
            success: false,
            error: 'Validation failed',
            errors: formattedErrors
        });
    }
    
    // Replace req.body with sanitized data
    req.body = matchedData(req, { includeOptionals: true });
    
    next();
};

/**
 * Sanitize input data
 */
const sanitizeInput = (data) => {
    if (typeof data === 'string') {
        return data
            .trim()
            .replace(/[<>]/g, '') // Remove HTML tags
            .slice(0, 1000); // Limit length
    }
    
    if (typeof data === 'object' && data !== null) {
        const sanitized = {};
        for (const [key, value] of Object.entries(data)) {
            sanitized[key] = sanitizeInput(value);
        }
        return sanitized;
    }
    
    return data;
};

/**
 * Sanitize request body middleware
 */
const sanitizeBody = (req, res, next) => {
    if (req.body) {
        req.body = sanitizeInput(req.body);
    }
    next();
};

/**
 * Validate pagination parameters
 */
const validatePagination = (req, res, next) => {
    const { page = 1, limit = 20 } = req.query;
    
    req.pagination = {
        page: Math.max(1, parseInt(page)),
        limit: Math.min(100, Math.max(1, parseInt(limit))),
        skip: (Math.max(1, parseInt(page)) - 1) * Math.min(100, Math.max(1, parseInt(limit)))
    };
    
    next();
};

/**
 * Validate MongoDB ObjectId
 */
const validateObjectId = (id) => {
    const mongoose = require('mongoose');
    return mongoose.Types.ObjectId.isValid(id);
};

/**
 * Validate email format
 */
const validateEmail = (email) => {
    const re = /^[^\s@]+@([^\s@.,]+\.)+[^\s@.,]{2,}$/;
    return re.test(email);
};

/**
 * Validate phone number
 */
const validatePhone = (phone) => {
    const re = /^[\+]?[(]?[0-9]{1,4}[)]?[-\s\.]?[(]?[0-9]{1,4}[)]?[-\s\.]?[0-9]{1,5}[-\s\.]?[0-9]{1,5}$/;
    return re.test(phone);
};

/**
 * Validate password strength
 */
const validatePassword = (password) => {
    const requirements = {
        minLength: 8,
        hasUppercase: /[A-Z]/.test(password),
        hasLowercase: /[a-z]/.test(password),
        hasNumber: /\d/.test(password),
        hasSpecial: /[@$!%*?&]/.test(password)
    };
    
    const isValid = password.length >= requirements.minLength &&
                    requirements.hasUppercase &&
                    requirements.hasLowercase &&
                    requirements.hasNumber &&
                    requirements.hasSpecial;
    
    return {
        isValid,
        requirements
    };
};

/**
 * Validate trading symbol
 */
const validateSymbol = (symbol) => {
    const validSymbols = [
        // Crypto
        'BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'XRPUSDT', 'ADAUSDT',
        // Forex
        'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD',
        // Indices
        'SPX500', 'NAS100', 'DAX30', 'FTSE100',
        // Commodities
        'XAUUSD', 'XAGUSD', 'USOIL', 'UKOIL'
    ];
    
    return validSymbols.includes(symbol.toUpperCase());
};

/**
 * Validate timeframe
 */
const validateTimeframe = (timeframe) => {
    const validTimeframes = ['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w', '1M'];
    return validTimeframes.includes(timeframe);
};

/**
 * Validate date range
 */
const validateDateRange = (startDate, endDate) => {
    const start = new Date(startDate);
    const end = new Date(endDate);
    
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        return { isValid: false, error: 'Invalid date format' };
    }
    
    if (start > end) {
        return { isValid: false, error: 'Start date must be before end date' };
    }
    
    const maxRange = 365 * 24 * 60 * 60 * 1000; // 1 year
    if (end - start > maxRange) {
        return { isValid: false, error: 'Date range cannot exceed 1 year' };
    }
    
    return { isValid: true };
};

module.exports = {
    validateRequest,
    sanitizeBody,
    sanitizeInput,
    validatePagination,
    validateObjectId,
    validateEmail,
    validatePhone,
    validatePassword,
    validateSymbol,
    validateTimeframe,
    validateDateRange
};