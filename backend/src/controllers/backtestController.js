/**
 * Backtest Controller - Strategy Testing
 */
const { AIClient } = require('../services/ai/aiClient');
const { logger } = require('../utils/logger');
const Backtest = require('../models/Backtest');

class BacktestController {
    constructor() {
        this.aiClient = new AIClient();
    }

    /**
     * Run backtest
     * @route POST /api/backtest/run
     */
    async runBacktest(req, res) {
        try {
            const {
                symbol,
                startDate,
                endDate,
                initialCapital = 10000,
                riskPerTrade = 0.02,
                maxConcurrentTrades = 3,
                useAI = true
            } = req.body;

            const userId = req.user.id;

            // Create backtest record
            const backtest = new Backtest({
                userId,
                symbol,
                startDate,
                endDate,
                initialCapital,
                parameters: { riskPerTrade, maxConcurrentTrades, useAI },
                status: 'running'
            });

            await backtest.save();

            // Run async backtest
            this.runBacktestAsync(backtest._id, {
                symbol,
                startDate,
                endDate,
                initialCapital,
                riskPerTrade,
                maxConcurrentTrades,
                useAI,
                userId
            });

            res.json({
                success: true,
                backtestId: backtest._id,
                message: 'Backtest started'
            });

        } catch (error) {
            logger.error('Run backtest error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    /**
     * Async backtest execution
     */
    async runBacktestAsync(backtestId, params) {
        try {
            const {
                symbol,
                startDate,
                endDate,
                initialCapital,
                riskPerTrade,
                maxConcurrentTrades,
                useAI,
                userId
            } = params;

            // Call AI engine for backtest
            const result = await this.aiClient.runBacktest({
                symbol,
                start_date: startDate,
                end_date: endDate,
                initial_capital: initialCapital,
                risk_per_trade: riskPerTrade,
                max_concurrent_trades: maxConcurrentTrades,
                use_ai: useAI
            });

            // Calculate additional metrics
            const metrics = this.calculateMetrics(result.trades, initialCapital);

            // Update backtest record
            await Backtest.findByIdAndUpdate(backtestId, {
                status: 'completed',
                results: {
                    totalReturn: result.total_return,
                    sharpeRatio: result.sharpe_ratio,
                    maxDrawdown: result.max_drawdown,
                    winRate: result.win_rate,
                    totalTrades: result.total_trades,
                    profitFactor: result.profit_factor,
                    averageWin: metrics.avgWin,
                    averageLoss: metrics.avgLoss,
                    largestWin: metrics.largestWin,
                    largestLoss: metrics.largestLoss,
                    expectancy: metrics.expectancy,
                    recoveryFactor: metrics.recoveryFactor,
                    trades: result.trades,
                    equityCurve: result.equity_curve
                },
                completedAt: new Date()
            });

            logger.info(`Backtest ${backtestId} completed`);

        } catch (error) {
            logger.error(`Backtest ${backtestId} failed:`, error);
            
            await Backtest.findByIdAndUpdate(backtestId, {
                status: 'failed',
                error: error.message,
                completedAt: new Date()
            });
        }
    }

    /**
     * Get backtest status
     * @route GET /api/backtest/:id/status
     */
    async getStatus(req, res) {
        try {
            const { id } = req.params;
            const userId = req.user.id;

            const backtest = await Backtest.findOne({ _id: id, userId });

            if (!backtest) {
                return res.status(404).json({
                    success: false,
                    error: 'Backtest not found'
                });
            }

            res.json({
                success: true,
                status: backtest.status,
                progress: backtest.progress,
                results: backtest.status === 'completed' ? backtest.results : null,
                error: backtest.error
            });

        } catch (error) {
            logger.error('Get backtest status error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    /**
     * Get backtest history
     * @route GET /api/backtest/history
     */
    async getHistory(req, res) {
        try {
            const userId = req.user.id;
            const { limit = 20, offset = 0 } = req.query;

            const backtests = await Backtest.find({ userId })
                .sort({ createdAt: -1 })
                .skip(parseInt(offset))
                .limit(parseInt(limit));

            const total = await Backtest.countDocuments({ userId });

            res.json({
                success: true,
                backtests,
                pagination: {
                    total,
                    limit: parseInt(limit),
                    offset: parseInt(offset)
                }
            });

        } catch (error) {
            logger.error('Get backtest history error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    /**
     * Compare strategies
     * @route POST /api/backtest/compare
     */
    async compareStrategies(req, res) {
        try {
            const {
                symbol,
                startDate,
                endDate,
                initialCapital = 10000,
                strategies
            } = req.body;

            const results = {};

            for (const strategy of strategies) {
                const result = await this.aiClient.runBacktest({
                    symbol,
                    start_date: startDate,
                    end_date: endDate,
                    initial_capital: initialCapital,
                    strategy: strategy.name,
                    parameters: strategy.parameters
                });

                results[strategy.name] = {
                    totalReturn: result.total_return,
                    sharpeRatio: result.sharpe_ratio,
                    maxDrawdown: result.max_drawdown,
                    winRate: result.win_rate,
                    totalTrades: result.total_trades
                };
            }

            res.json({
                success: true,
                results,
                bestStrategy: this.getBestStrategy(results)
            });

        } catch (error) {
            logger.error('Compare strategies error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    /**
     * Calculate additional metrics
     */
    calculateMetrics(trades, initialCapital) {
        if (!trades || trades.length === 0) {
            return {
                avgWin: 0,
                avgLoss: 0,
                largestWin: 0,
                largestLoss: 0,
                expectancy: 0,
                recoveryFactor: 0
            };
        }

        const winningTrades = trades.filter(t => t.pnl > 0);
        const losingTrades = trades.filter(t => t.pnl < 0);

        const avgWin = winningTrades.length > 0 
            ? winningTrades.reduce((s, t) => s + t.pnl, 0) / winningTrades.length 
            : 0;
        
        const avgLoss = losingTrades.length > 0 
            ? Math.abs(losingTrades.reduce((s, t) => s + t.pnl, 0) / losingTrades.length)
            : 0;
        
        const largestWin = winningTrades.length > 0 
            ? Math.max(...winningTrades.map(t => t.pnl))
            : 0;
        
        const largestLoss = losingTrades.length > 0 
            ? Math.abs(Math.min(...losingTrades.map(t => t.pnl)))
            : 0;
        
        const totalPnL = trades.reduce((s, t) => s + t.pnl, 0);
        const expectancy = totalPnL / trades.length;
        
        const maxDrawdownAmount = this.calculateMaxDrawdown(trades);
        const recoveryFactor = maxDrawdownAmount > 0 
            ? totalPnL / maxDrawdownAmount 
            : 0;

        return {
            avgWin,
            avgLoss,
            largestWin,
            largestLoss,
            expectancy,
            recoveryFactor
        };
    }

    calculateMaxDrawdown(trades) {
        let peak = 0;
        let maxDrawdown = 0;
        let runningTotal = 0;

        for (const trade of trades) {
            runningTotal += trade.pnl;
            if (runningTotal > peak) peak = runningTotal;
            const drawdown = peak - runningTotal;
            if (drawdown > maxDrawdown) maxDrawdown = drawdown;
        }

        return maxDrawdown;
    }

    getBestStrategy(results) {
        let best = null;
        let bestScore = -Infinity;

        for (const [name, metrics] of Object.entries(results)) {
            const score = metrics.sharpeRatio * 0.4 + 
                         metrics.totalReturn * 0.3 + 
                         (1 - metrics.maxDrawdown) * 0.2 + 
                         metrics.winRate * 0.1;
            
            if (score > bestScore) {
                bestScore = score;
                best = name;
            }
        }

        return best;
    }

    /**
     * Delete backtest
     * @route DELETE /api/backtest/:id
     */
    async deleteBacktest(req, res) {
        try {
            const { id } = req.params;
            const userId = req.user.id;

            const result = await Backtest.findOneAndDelete({ _id: id, userId });

            if (!result) {
                return res.status(404).json({
                    success: false,
                    error: 'Backtest not found'
                });
            }

            res.json({
                success: true,
                message: 'Backtest deleted'
            });

        } catch (error) {
            logger.error('Delete backtest error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }
}

module.exports = new BacktestController();