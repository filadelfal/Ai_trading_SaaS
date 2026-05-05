/**
 * Rate Limiting Middleware
 * Prevents abuse and DDoS attacks
 */
const rateLimit = require('express-rate-limit');
const RedisStore = require('rate-limit-redis');
const { redisManager } = require('../config/redis');

// Default rate limiter
const defaultLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // Limit each IP to 100 requests per windowMs
    message: {
        success: false,
        error: 'Too many requests, please try again later.'
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
        // Use user ID if authenticated, otherwise IP
        return req.user?.id || req.ip;
    },
    skip: (req) => {
        // Skip rate limiting for admin users
        return req.user?.role === 'admin' || req.user?.role === 'super_admin';
    }
});

// Strict limiter for auth endpoints
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10, // 10 requests per window
    message: {
        success: false,
        error: 'Too many authentication attempts, please try again later.'
    },
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true
});

// Trade execution limiter
const tradeLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 20, // 20 trades per minute
    message: {
        success: false,
        error: 'Trade rate limit exceeded. Please slow down.'
    },
    keyGenerator: (req) => req.user.id,
    standardHeaders: true
});

// WebSocket connection limiter
const wsLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 5,
    message: {
        success: false,
        error: 'Too many connection attempts'
    }
});

/**
 * Custom rate limiter factory
 * @param {Object} options - Rate limit options
 */
const createRateLimiter = (options) => {
    const {
        windowMs = 60000,
        max = 10,
        message = 'Rate limit exceeded',
        keyGenerator = (req) => req.user?.id || req.ip
    } = options;
    
    return rateLimit({
        windowMs,
        max,
        message: { success: false, error: message },
        standardHeaders: true,
        legacyHeaders: false,
        keyGenerator,
        store: new RedisStore({
            sendCommand: (...args) => redisManager.client.call(...args),
            prefix: 'rl:'
        })
    });
};

/**
 * IP-based rate limiter
 */
const ipLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    message: 'Too many requests from this IP',
    keyGenerator: (req) => req.ip
});

/**
 * Per-endpoint rate limiter
 */
const endpointLimiter = (endpoint, limits) => {
    return async (req, res, next) => {
        const key = `${endpoint}:${req.user?.id || req.ip}`;
        const current = await redisManager.get(key) || 0;
        
        const limit = limits[req.user?.plan || 'free'] || limits.free;
        
        if (current >= limit) {
            return res.status(429).json({
                success: false,
                error: `Rate limit exceeded for ${endpoint}. Limit: ${limit}/hour`
            });
        }
        
        // Increment counter
        await redisManager.set(key, current + 1, 3600);
        
        next();
    };
};

module.exports = {
    defaultLimiter,
    authLimiter,
    tradeLimiter,
    wsLimiter,
    createRateLimiter,
    ipLimiter,
    endpointLimiter
};