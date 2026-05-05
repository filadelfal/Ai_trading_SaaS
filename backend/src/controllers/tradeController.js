/**
 * Trade Controller - Complete Order Management System
 * Handles trade execution, position management, and order routing
 */
const Trade = require('../models/Trade');
const User = require('../models/User');
const { RiskManager } = require('../services/risk/riskManager');
const { ExecutionEngine } = require('../services/broker/executionEngine');
const { AIClient } = require('../services/ai/aiClient');
const { logger } = require('../utils/logger');
const { validationResult } = require('express-validator');
const mongoose = require('mongoose');

class TradeController {
    constructor() {
        this.riskManager = new RiskManager();
        this.executionEngine = new ExecutionEngine();
        this.aiClient = new AIClient();
    }

    /**
     * Execute a new trade
     * @route POST /api/trades/execute
     */
    async executeTrade(req, res) {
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

            const { 
                symbol, 
                action, 
                quantity, 
                orderType = 'MARKET',
                stopLoss, 
                takeProfit, 
                leverage = 1,
                notes 
            } = req.body;

            const userId = req.user.id;

            // Get user with subscription
            const user = await User.findById(userId).session(session);
            if (!user) {
                await session.abortTransaction();
                return res.status(404).json({ 
                    success: false, 
                    error: 'User not found' 
                });
            }

            // Check if user is active
            if (user.status !== 'active') {
                await session.abortTransaction();
                return res.status(403).json({ 
                    success: false, 
                    error: 'Account is not active' 
                });
            }

            // Get AI signal for confirmation
            const aiSignal = await this.aiClient.getSignal(symbol);
            
            // Validate signal alignment
            const signalMatch = this.validateSignal(action, aiSignal);
            if (!signalMatch.allowed) {
                await session.abortTransaction();
                return res.status(400).json({
                    success: false,
                    error: signalMatch.reason,
                    aiSignal: aiSignal
                });
            }

            // Pre-trade risk checks
            const riskCheck = await this.riskManager.preTradeRiskCheck({
                userId,
                symbol,
                action,
                quantity,
                leverage,
                stopLoss,
                takeProfit,
                portfolioValue: await this.getUserPortfolio(userId)
            });

            if (!riskCheck.allowed) {
                await session.abortTransaction();
                return res.status(400).json({
                    success: false,
                    error: riskCheck.reason,
                    riskMetrics: riskCheck.metrics
                });
            }

            // Calculate position size based on risk
            const adjustedQuantity = riskCheck.metrics.optimalSize || quantity;
            
            // Get current market price
            const marketPrice = await this.executionEngine.getMarketPrice(symbol);
            
            // Calculate margin requirement
            const margin = (marketPrice * adjustedQuantity) / leverage;
            
            // Check if user has sufficient balance
            const balance = await this.getUserBalance(userId);
            if (margin > balance) {
                await session.abortTransaction();
                return res.status(400).json({
                    success: false,
                    error: 'Insufficient balance',
                    required: margin,
                    available: balance
                });
            }

            // Prepare order
            const orderData = {
                userId,
                symbol: symbol.toUpperCase(),
                action,
                quantity: adjustedQuantity,
                orderType,
                stopLoss,
                takeProfit,
                leverage,
                aiSignal,
                riskMetrics: riskCheck.metrics,
                notes
            };

            // Execute order
            const executionResult = await this.executionEngine.executeOrder(orderData);
            
            if (!executionResult.success) {
                await session.abortTransaction();
                return res.status(500).json({
                    success: false,
                    error: executionResult.error,
                    details: executionResult.details
                });
            }

            // Create trade record
            const trade = new Trade({
                userId,
                orderId: executionResult.orderId,
                symbol: symbol.toUpperCase(),
                action,
                type: orderType,
                status: 'OPEN',
                entryPrice: executionResult.executedPrice,
                quantity: adjustedQuantity,
                stopLoss,
                takeProfit,
                leverage,
                margin,
                aiSignal,
                riskMetrics: riskCheck.metrics,
                executionDetails: {
                    broker: executionResult.broker,
                    latency: executionResult.latency,
                    slippage: executionResult.slippage,
                    fillPrice: executionResult.executedPrice
                },
                notes,
                openedAt: new Date()
            });

            await trade.save({ session });

            // Update user balance (reserve margin)
            await this.updateUserBalance(userId, -margin, session);

            // Log trade execution
            logger.info(`Trade executed: ${executionResult.orderId} for user ${userId}`, {
                symbol,
                action,
                quantity: adjustedQuantity,
                price: executionResult.executedPrice,
                aiConfidence: aiSignal.confidence
            });

            await session.commitTransaction();

            // Emit real-time update via WebSocket
            if (req.app.get('io')) {
                req.app.get('io').to(`user_${userId}`).emit('trade_executed', {
                    trade: trade.toJSON(),
                    execution: executionResult
                });
            }

            return res.status(201).json({
                success: true,
                trade: trade.toJSON(),
                execution: executionResult,
                riskMetrics: riskCheck.metrics,
                aiSignal
            });

        } catch (error) {
            await session.abortTransaction();
            logger.error('Trade execution error:', error);
            return res.status(500).json({
                success: false,
                error: 'Failed to execute trade',
                message: error.message
            });
        } finally {
            session.endSession();
        }
    }

    /**
     * Close an existing position
     * @route POST /api/trades/close/:orderId
     */
    async closePosition(req, res) {
        const session = await mongoose.startSession();
        session.startTransaction();

        try {
            const { orderId } = req.params;
            const userId = req.user.id;

            // Find the trade
            const trade = await Trade.findOne({ 
                orderId, 
                userId, 
                status: 'OPEN' 
            }).session(session);

            if (!trade) {
                await session.abortTransaction();
                return res.status(404).json({
                    success: false,
                    error: 'Open position not found'
                });
            }

            // Get current market price
            const currentPrice = await this.executionEngine.getMarketPrice(trade.symbol);
            
            // Calculate PnL
            let pnl = 0;
            let exitPrice = currentPrice;
            
            if (trade.action === 'BUY') {
                pnl = (currentPrice - trade.entryPrice) * trade.quantity;
            } else {
                pnl = (trade.entryPrice - currentPrice) * trade.quantity;
            }

            // Execute close order
            const closeResult = await this.executionEngine.closeOrder({
                orderId: trade.orderId,
                symbol: trade.symbol,
                quantity: trade.quantity,
                price: currentPrice
            });

            if (!closeResult.success) {
                await session.abortTransaction();
                return res.status(500).json({
                    success: false,
                    error: closeResult.error
                });
            }

            // Update trade record
            trade.status = 'CLOSED';
            trade.exitPrice = exitPrice;
            trade.pnl = pnl;
            trade.pnlPercent = (pnl / (trade.entryPrice * trade.quantity)) * 100;
            trade.closedAt = new Date();
            trade.executionDetails.exitLatency = closeResult.latency;
            trade.executionDetails.exitSlippage = closeResult.slippage;

            await trade.save({ session });

            // Return margin + profit/loss to user
            const returnAmount = trade.margin + pnl - trade.fees;
            await this.updateUserBalance(userId, returnAmount, session);

            // Update user statistics
            await this.updateUserStats(userId, trade, session);

            await session.commitTransaction();

            // Emit update
            if (req.app.get('io')) {
                req.app.get('io').to(`user_${userId}`).emit('position_closed', {
                    trade: trade.toJSON(),
                    pnl,
                    pnlPercent: trade.pnlPercent
                });
            }

            return res.json({
                success: true,
                trade: trade.toJSON(),
                pnl,
                pnlPercent: trade.pnlPercent,
                returnAmount
            });

        } catch (error) {
            await session.abortTransaction();
            logger.error('Position closing error:', error);
            return res.status(500).json({
                success: false,
                error: 'Failed to close position'
            });
        } finally {
            session.endSession();
        }
    }

    /**
     * Get all open positions for user
     * @route GET /api/trades/positions
     */
    async getOpenPositions(req, res) {
        try {
            const userId = req.user.id;
            
            const positions = await Trade.find({
                userId,
                status: 'OPEN'
            }).sort({ openedAt: -1 });

            // Get current prices and calculate unrealized PnL
            const positionsWithPnL = await Promise.all(positions.map(async (position) => {
                const currentPrice = await this.executionEngine.getMarketPrice(position.symbol);
                let unrealizedPnL = 0;
                
                if (position.action === 'BUY') {
                    unrealizedPnL = (currentPrice - position.entryPrice) * position.quantity;
                } else {
                    unrealizedPnL = (position.entryPrice - currentPrice) * position.quantity;
                }
                
                const unrealizedPnLPercent = (unrealizedPnL / (position.entryPrice * position.quantity)) * 100;
                
                return {
                    ...position.toJSON(),
                    currentPrice,
                    unrealizedPnL,
                    unrealizedPnLPercent
                };
            }));

            // Calculate total exposure
            const totalExposure = positionsWithPnL.reduce((sum, pos) => 
                sum + (pos.entryPrice * pos.quantity), 0
            );

            const totalUnrealizedPnL = positionsWithPnL.reduce((sum, pos) => 
                sum + pos.unrealizedPnL, 0
            );

            return res.json({
                success: true,
                positions: positionsWithPnL,
                summary: {
                    totalPositions: positions.length,
                    totalExposure,
                    totalUnrealizedPnL,
                    averageExposure: totalExposure / (positions.length || 1)
                }
            });

        } catch (error) {
            logger.error('Get positions error:', error);
            return res.status(500).json({
                success: false,
                error: 'Failed to fetch positions'
            });
        }
    }

    /**
     * Get trade history
     * @route GET /api/trades/history
     */
    async getTradeHistory(req, res) {
        try {
            const userId = req.user.id;
            const { 
                limit = 50, 
                offset = 0, 
                symbol, 
                status,
                startDate,
                endDate 
            } = req.query;

            const query = { userId };
            
            if (symbol) query.symbol = symbol.toUpperCase();
            if (status) query.status = status;
            if (startDate || endDate) {
                query.openedAt = {};
                if (startDate) query.openedAt.$gte = new Date(startDate);
                if (endDate) query.openedAt.$lte = new Date(endDate);
            }

            const trades = await Trade.find(query)
                .sort({ openedAt: -1 })
                .skip(parseInt(offset))
                .limit(parseInt(limit));

            const total = await Trade.countDocuments(query);

            // Calculate performance metrics
            const metrics = await this.calculatePerformanceMetrics(userId, trades);

            return res.json({
                success: true,
                trades,
                pagination: {
                    total,
                    limit: parseInt(limit),
                    offset: parseInt(offset),
                    pages: Math.ceil(total / parseInt(limit))
                },
                metrics
            });

        } catch (error) {
            logger.error('Trade history error:', error);
            return res.status(500).json({
                success: false,
                error: 'Failed to fetch trade history'
            });
        }
    }

    /**
     * Modify position (SL/TP)
     * @route PUT /api/trades/:orderId
     */
    async modifyPosition(req, res) {
        try {
            const { orderId } = req.params;
            const { stopLoss, takeProfit } = req.body;
            const userId = req.user.id;

            const trade = await Trade.findOne({ orderId, userId, status: 'OPEN' });
            
            if (!trade) {
                return res.status(404).json({
                    success: false,
                    error: 'Open position not found'
                });
            }

            // Update stop loss and take profit
            if (stopLoss !== undefined) trade.stopLoss = stopLoss;
            if (takeProfit !== undefined) trade.takeProfit = takeProfit;
            
            await trade.save();

            // Update on broker side
            await this.executionEngine.modifyOrder(orderId, { stopLoss, takeProfit });

            return res.json({
                success: true,
                trade: trade.toJSON(),
                message: 'Position modified successfully'
            });

        } catch (error) {
            logger.error('Modify position error:', error);
            return res.status(500).json({
                success: false,
                error: 'Failed to modify position'
            });
        }
    }

    /**
     * Get trade statistics
     * @route GET /api/trades/stats
     */
    async getTradeStats(req, res) {
        try {
            const userId = req.user.id;
            const { period = '30d' } = req.query;

            const days = parseInt(period);
            const startDate = new Date();
            startDate.setDate(startDate.getDate() - days);

            const stats = await Trade.aggregate([
                {
                    $match: {
                        userId: mongoose.Types.ObjectId(userId),
                        openedAt: { $gte: startDate },
                        status: 'CLOSED'
                    }
                },
                {
                    $group: {
                        _id: null,
                        totalTrades: { $sum: 1 },
                        totalPnL: { $sum: '$pnl' },
                        winningTrades: { $sum: { $cond: [{ $gt: ['$pnl', 0] }, 1, 0] } },
                        losingTrades: { $sum: { $cond: [{ $lt: ['$pnl', 0] }, 1, 0] } },
                        totalFees: { $sum: '$fees' },
                        avgPnl: { $avg: '$pnl' },
                        maxPnl: { $max: '$pnl' },
                        minPnl: { $min: '$pnl' },
                        totalVolume: { $sum: { $multiply: ['$entryPrice', '$quantity'] } }
                    }
                }
            ]);

            // Get daily PnL for chart
            const dailyPnL = await Trade.aggregate([
                {
                    $match: {
                        userId: mongoose.Types.ObjectId(userId),
                        openedAt: { $gte: startDate },
                        status: 'CLOSED'
                    }
                },
                {
                    $group: {
                        _id: { $dateToString: { format: "%Y-%m-%d", date: "$closedAt" } },
                        pnl: { $sum: '$pnl' },
                        trades: { $sum: 1 }
                    }
                },
                { $sort: { _id: 1 } }
            ]);

            const result = stats[0] || {
                totalTrades: 0,
                totalPnL: 0,
                winningTrades: 0,
                losingTrades: 0,
                totalFees: 0,
                avgPnl: 0,
                maxPnl: 0,
                minPnl: 0,
                totalVolume: 0
            };

            result.winRate = result.totalTrades > 0 
                ? (result.winningTrades / result.totalTrades) * 100 
                : 0;
            
            result.profitFactor = result.losingTrades > 0 
                ? Math.abs(result.totalPnL / (result.losingTrades * result.avgPnl))
                : result.totalPnL > 0 ? Infinity : 0;

            return res.json({
                success: true,
                stats: result,
                dailyPnL,
                period: `${days} days`
            });

        } catch (error) {
            logger.error('Trade stats error:', error);
            return res.status(500).json({
                success: false,
                error: 'Failed to fetch trade statistics'
            });
        }
    }

    /**
     * Batch close all positions
     * @route POST /api/trades/close-all
     */
    async closeAllPositions(req, res) {
        const session = await mongoose.startSession();
        session.startTransaction();

        try {
            const userId = req.user.id;
            
            const openPositions = await Trade.find({ 
                userId, 
                status: 'OPEN' 
            }).session(session);

            if (openPositions.length === 0) {
                return res.json({
                    success: true,
                    message: 'No open positions to close',
                    closed: 0
                });
            }

            const results = [];
            let totalPnL = 0;

            for (const position of openPositions) {
                const currentPrice = await this.executionEngine.getMarketPrice(position.symbol);
                
                let pnl = 0;
                if (position.action === 'BUY') {
                    pnl = (currentPrice - position.entryPrice) * position.quantity;
                } else {
                    pnl = (position.entryPrice - currentPrice) * position.quantity;
                }

                // Close position
                await this.executionEngine.closeOrder({
                    orderId: position.orderId,
                    symbol: position.symbol,
                    quantity: position.quantity,
                    price: currentPrice
                });

                // Update trade record
                position.status = 'CLOSED';
                position.exitPrice = currentPrice;
                position.pnl = pnl;
                position.pnlPercent = (pnl / (position.entryPrice * position.quantity)) * 100;
                position.closedAt = new Date();
                
                await position.save({ session });
                
                totalPnL += pnl;
                results.push({
                    symbol: position.symbol,
                    pnl,
                    orderId: position.orderId
                });
            }

            // Return total funds
            await this.updateUserBalance(userId, totalPnL, session);

            await session.commitTransaction();

            return res.json({
                success: true,
                message: `Closed ${results.length} positions`,
                totalPnL,
                results
            });

        } catch (error) {
            await session.abortTransaction();
            logger.error('Close all error:', error);
            return res.status(500).json({
                success: false,
                error: 'Failed to close positions'
            });
        } finally {
            session.endSession();
        }
    }

    // Helper Methods
    validateSignal(action, aiSignal) {
        if (!aiSignal || aiSignal.signal === 'HOLD') {
            return { allowed: true, reason: 'No conflicting signal' };
        }

        if (action === aiSignal.signal) {
            return { allowed: true, reason: 'Signal aligned' };
        }

        if (aiSignal.confidence < 0.6) {
            return { allowed: true, reason: 'Low confidence signal ignored' };
        }

        return { 
            allowed: false, 
            reason: `AI signal suggests ${aiSignal.signal} with ${(aiSignal.confidence * 100).toFixed(1)}% confidence` 
        };
    }

    async getUserPortfolio(userId) {
        const trades = await Trade.find({ userId, status: 'OPEN' });
        let portfolioValue = 0;
        
        for (const trade of trades) {
            const currentPrice = await this.executionEngine.getMarketPrice(trade.symbol);
            portfolioValue += currentPrice * trade.quantity;
        }
        
        return portfolioValue;
    }

    async getUserBalance(userId) {
        const user = await User.findById(userId);
        return user?.metadata?.get('balance') || 10000; // Default $10,000
    }

    async updateUserBalance(userId, amount, session) {
        await User.findByIdAndUpdate(userId, {
            $inc: { 'metadata.balance': amount }
        }, { session });
    }

    async updateUserStats(userId, trade, session) {
        const stats = await Trade.getUserStats(userId);
        await User.findByIdAndUpdate(userId, {
            $set: {
                'metadata.tradingStats': stats
            }
        }, { session });
    }

    async calculatePerformanceMetrics(userId, trades) {
        if (trades.length === 0) return null;

        const closedTrades = trades.filter(t => t.status === 'CLOSED');
        if (closedTrades.length === 0) return null;

        const returns = closedTrades.map(t => t.pnlPercent);
        const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
        const stdDev = Math.sqrt(
            returns.map(r => Math.pow(r - avgReturn, 2))
                .reduce((a, b) => a + b, 0) / returns.length
        );

        const sharpeRatio = stdDev > 0 ? (avgReturn / stdDev) * Math.sqrt(252) : 0;
        
        // Calculate maximum drawdown
        let cumulativeReturns = [];
        let runningSum = 0;
        for (const ret of returns) {
            runningSum += ret;
            cumulativeReturns.push(runningSum);
        }
        
        let maxDrawdown = 0;
        let peak = cumulativeReturns[0] || 0;
        for (const value of cumulativeReturns) {
            if (value > peak) peak = value;
            const drawdown = (peak - value) / (peak + 1);
            if (drawdown > maxDrawdown) maxDrawdown = drawdown;
        }

        return {
            sharpeRatio: sharpeRatio.toFixed(2),
            maxDrawdown: (maxDrawdown * 100).toFixed(2),
            averageReturn: avgReturn.toFixed(2),
            volatility: stdDev.toFixed(2),
            totalTrades: closedTrades.length
        };
    }
}

module.exports = new TradeController();