/**
 * User Controller - Authentication, Profile, KYC Management
 */
const User = require('../models/User');
const Trade = require('../models/Trade');
const Subscription = require('../models/Subscription');
const { logger } = require('../utils/logger');
const { validationResult } = require('express-validator');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

class UserController {
    /**
     * Register new user
     * @route POST /api/users/register
     */
    async register(req, res) {
        const session = await mongoose.startSession();
        session.startTransaction();

        try {
            const errors = validationResult(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({ 
                    success: false, 
                    errors: errors.array() 
                });
            }

            const { email, password, firstName, lastName, phoneNumber, referralCode } = req.body;

            // Check if user exists
            const existingUser = await User.findOne({ email });
            if (existingUser) {
                return res.status(400).json({
                    success: false,
                    error: 'User already exists with this email'
                });
            }

            // Create user
            const user = new User({
                email,
                password,
                firstName,
                lastName,
                phoneNumber,
                metadata: new Map([
                    ['balance', 10000], // Demo balance
                    ['totalDeposits', 0],
                    ['totalWithdrawals', 0],
                    ['tradingStats', {}]
                ])
            });

            // Handle referral
            if (referralCode) {
                const referrer = await User.findOne({ referralCode });
                if (referrer) {
                    user.referredBy = referrer._id;
                    // Give referrer bonus
                    await User.findByIdAndUpdate(referrer._id, {
                        $inc: { 'metadata.balance': 100 } // $100 referral bonus
                    });
                }
            }

            await user.save({ session });

            // Create default subscription
            const subscription = new Subscription({
                userId: user._id,
                plan: 'free',
                status: 'active',
                startDate: new Date(),
                endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
            });
            await subscription.save({ session });

            // Generate tokens
            const token = user.generateAuthToken();
            const refreshToken = user.generateRefreshToken();

            await session.commitTransaction();

            // Remove sensitive data
            user.password = undefined;

            return res.status(201).json({
                success: true,
                user: user.toJSON(),
                token,
                refreshToken,
                message: 'Registration successful'
            });

        } catch (error) {
            await session.abortTransaction();
            logger.error('Registration error:', error);
            return res.status(500).json({
                success: false,
                error: 'Registration failed'
            });
        } finally {
            session.endSession();
        }
    }

    /**
     * Login user
     * @route POST /api/users/login
     */
    async login(req, res) {
        try {
            const { email, password } = req.body;

            // Find user with password field
            const user = await User.findOne({ email })
                .select('+password +failedLoginAttempts +lockedUntil');

            if (!user) {
                return res.status(401).json({
                    success: false,
                    error: 'Invalid credentials'
                });
            }

            // Check if account is locked
            if (user.isLocked()) {
                return res.status(401).json({
                    success: false,
                    error: 'Account is locked. Try again later.',
                    lockedUntil: user.lockedUntil
                });
            }

            // Verify password
            const isMatch = await user.comparePassword(password);
            if (!isMatch) {
                await user.incrementLoginAttempts();
                return res.status(401).json({
                    success: false,
                    error: 'Invalid credentials',
                    attemptsLeft: 5 - user.failedLoginAttempts
                });
            }

            // Reset login attempts on success
            await user.resetLoginAttempts();

            // Update last login
            user.lastLogin = new Date();
            user.lastIP = req.ip;
            await user.save();

            // Generate tokens
            const token = user.generateAuthToken();
            const refreshToken = user.generateRefreshToken();

            // Remove sensitive data
            user.password = undefined;
            user.failedLoginAttempts = undefined;
            user.lockedUntil = undefined;

            return res.json({
                success: true,
                user: user.toJSON(),
                token,
                refreshToken
            });

        } catch (error) {
            logger.error('Login error:', error);
            return res.status(500).json({
                success: false,
                error: 'Login failed'
            });
        }
    }

    /**
     * Refresh token
     * @route POST /api/users/refresh-token
     */
    async refreshToken(req, res) {
        try {
            const { refreshToken } = req.body;

            if (!refreshToken) {
                return res.status(401).json({
                    success: false,
                    error: 'Refresh token required'
                });
            }

            const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
            const user = await User.findById(decoded.id);

            if (!user) {
                return res.status(401).json({
                    success: false,
                    error: 'Invalid refresh token'
                });
            }

            const newToken = user.generateAuthToken();
            const newRefreshToken = user.generateRefreshToken();

            return res.json({
                success: true,
                token: newToken,
                refreshToken: newRefreshToken
            });

        } catch (error) {
            logger.error('Refresh token error:', error);
            return res.status(401).json({
                success: false,
                error: 'Invalid refresh token'
            });
        }
    }

    /**
     * Get user profile
     * @route GET /api/users/profile
     */
    async getProfile(req, res) {
        try {
            const user = await User.findById(req.user.id)
                .populate('subscription')
                .populate('trades', null, { limit: 10, sort: { createdAt: -1 } });

            if (!user) {
                return res.status(404).json({
                    success: false,
                    error: 'User not found'
                });
            }

            // Get trading statistics
            const tradingStats = await Trade.getUserStats(req.user.id);
            
            // Get subscription details
            const subscription = await Subscription.findOne({ 
                userId: req.user.id, 
                status: 'active' 
            });

            return res.json({
                success: true,
                user: user.toJSON(),
                tradingStats,
                subscription
            });

        } catch (error) {
            logger.error('Get profile error:', error);
            return res.status(500).json({
                success: false,
                error: 'Failed to fetch profile'
            });
        }
    }

    /**
     * Update user profile
     * @route PUT /api/users/profile
     */
    async updateProfile(req, res) {
        try {
            const updates = ['firstName', 'lastName', 'phoneNumber', 'settings'];
            const updateData = {};

            for (const field of updates) {
                if (req.body[field] !== undefined) {
                    updateData[field] = req.body[field];
                }
            }

            const user = await User.findByIdAndUpdate(
                req.user.id,
                { $set: updateData },
                { new: true, runValidators: true }
            );

            if (!user) {
                return res.status(404).json({
                    success: false,
                    error: 'User not found'
                });
            }

            return res.json({
                success: true,
                user: user.toJSON(),
                message: 'Profile updated successfully'
            });

        } catch (error) {
            logger.error('Update profile error:', error);
            return res.status(500).json({
                success: false,
                error: 'Failed to update profile'
            });
        }
    }

    /**
     * Change password
     * @route POST /api/users/change-password
     */
    async changePassword(req, res) {
        try {
            const { currentPassword, newPassword } = req.body;

            const user = await User.findById(req.user.id).select('+password');
            
            if (!user) {
                return res.status(404).json({
                    success: false,
                    error: 'User not found'
                });
            }

            const isMatch = await user.comparePassword(currentPassword);
            if (!isMatch) {
                return res.status(401).json({
                    success: false,
                    error: 'Current password is incorrect'
                });
            }

            user.password = newPassword;
            await user.save();

            return res.json({
                success: true,
                message: 'Password changed successfully'
            });

        } catch (error) {
            logger.error('Change password error:', error);
            return res.status(500).json({
                success: false,
                error: 'Failed to change password'
            });
        }
    }

    /**
     * Forgot password - send reset email
     * @route POST /api/users/forgot-password
     */
    async forgotPassword(req, res) {
        try {
            const { email } = req.body;

            const user = await User.findOne({ email });
            if (!user) {
                // Don't reveal that user doesn't exist
                return res.json({
                    success: true,
                    message: 'If email exists, reset link has been sent'
                });
            }

            const resetToken = user.generatePasswordResetToken();
            await user.save();

            // Send email (implement email service)
            const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${resetToken}`;
            
            // TODO: Send email with resetUrl
            logger.info(`Password reset URL for ${email}: ${resetUrl}`);

            return res.json({
                success: true,
                message: 'Password reset link sent to email'
            });

        } catch (error) {
            logger.error('Forgot password error:', error);
            return res.status(500).json({
                success: false,
                error: 'Failed to process request'
            });
        }
    }

    /**
     * Reset password
     * @route POST /api/users/reset-password
     */
    async resetPassword(req, res) {
        try {
            const { token, newPassword } = req.body;

            const hashedToken = crypto
                .createHash('sha256')
                .update(token)
                .digest('hex');

            const user = await User.findOne({
                passwordResetToken: hashedToken,
                passwordResetExpires: { $gt: Date.now() }
            });

            if (!user) {
                return res.status(400).json({
                    success: false,
                    error: 'Invalid or expired reset token'
                });
            }

            user.password = newPassword;
            user.passwordResetToken = undefined;
            user.passwordResetExpires = undefined;
            await user.save();

            return res.json({
                success: true,
                message: 'Password reset successful'
            });

        } catch (error) {
            logger.error('Reset password error:', error);
            return res.status(500).json({
                success: false,
                error: 'Failed to reset password'
            });
        }
    }

    /**
     * Get user balance
     * @route GET /api/users/balance
     */
    async getBalance(req, res) {
        try {
            const user = await User.findById(req.user.id);
            
            const balance = user.metadata?.get('balance') || 0;
            const equity = await this.calculateEquity(req.user.id);
            const margin = await this.calculateMargin(req.user.id);
            const freeMargin = equity - margin;

            return res.json({
                success: true,
                balance,
                equity,
                margin,
                freeMargin,
                marginLevel: margin > 0 ? (equity / margin) * 100 : 100
            });

        } catch (error) {
            logger.error('Get balance error:', error);
            return res.status(500).json({
                success: false,
                error: 'Failed to fetch balance'
            });
        }
    }

    async calculateEquity(userId) {
        const user = await User.findById(userId);
        const balance = user.metadata?.get('balance') || 0;
        
        const openTrades = await Trade.find({ userId, status: 'OPEN' });
        let unrealizedPnL = 0;
        
        for (const trade of openTrades) {
            // Would get current price from market data
            const currentPrice = trade.entryPrice; // Placeholder
            if (trade.action === 'BUY') {
                unrealizedPnL += (currentPrice - trade.entryPrice) * trade.quantity;
            } else {
                unrealizedPnL += (trade.entryPrice - currentPrice) * trade.quantity;
            }
        }
        
        return balance + unrealizedPnL;
    }

    async calculateMargin(userId) {
        const openTrades = await Trade.find({ userId, status: 'OPEN' });
        return openTrades.reduce((sum, trade) => sum + (trade.margin || 0), 0);
    }

    /**
     * Get API keys
     * @route GET /api/users/api-keys
     */
    async getApiKeys(req, res) {
        try {
            const user = await User.findById(req.user.id)
                .select('+apiKey +apiSecret');

            return res.json({
                success: true,
                apiKey: user.apiKey,
                apiSecret: user.apiSecret,
                message: 'Store your API secret securely. It will not be shown again.'
            });

        } catch (error) {
            logger.error('Get API keys error:', error);
            return res.status(500).json({
                success: false,
                error: 'Failed to fetch API keys'
            });
        }
    }

    /**
     * Regenerate API keys
     * @route POST /api/users/regenerate-api-keys
     */
    async regenerateApiKeys(req, res) {
        try {
            const user = await User.findById(req.user.id);
            
            user.apiKey = crypto.randomBytes(32).toString('hex');
            user.apiSecret = crypto.randomBytes(64).toString('hex');
            await user.save();

            return res.json({
                success: true,
                apiKey: user.apiKey,
                apiSecret: user.apiSecret,
                message: 'API keys regenerated successfully'
            });

        } catch (error) {
            logger.error('Regenerate API keys error:', error);
            return res.status(500).json({
                success: false,
                error: 'Failed to regenerate API keys'
            });
        }
    }
}

module.exports = new UserController();