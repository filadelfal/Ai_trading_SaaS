/**
 * Institutional Risk Management System
 * Complete risk engine with Kelly Criterion, VaR, Drawdown Control, and Position Sizing
 */
const { redisManager } = require('../../config/redis');
const { logger } = require('../../utils/logger');
const Trade = require('../../models/Trade');
const User = require('../../models/User');

class RiskManager {
    constructor() {
        this.riskLimits = {
            // Global limits
            maxDailyLoss: 0.05,          // 5% max daily loss
            maxWeeklyLoss: 0.10,         // 10% max weekly loss
            maxMonthlyLoss: 0.20,        // 20% max monthly loss
            maxDrawdown: 0.25,           // 25% max drawdown from peak
            maxPositionSize: 0.10,       // 10% of portfolio per position
            maxTotalExposure: 0.50,      // 50% total portfolio exposure
            maxLeverage: 10,              // 10x max leverage
            minRiskReward: 2,            // Minimum 1:2 risk-reward
            maxCorrelation: 0.70,        // Max correlation between positions
            maxDailyTrades: 50,          // Max trades per day
            maxSlippage: 0.01,           // 1% max slippage
            maxSpread: 0.002,            // 0.2% max spread
        };

        this.volatilityScales = {
            low: { multiplier: 1.5, maxPosition: 0.15 },
            normal: { multiplier: 1.0, maxPosition: 0.10 },
            high: { multiplier: 0.5, maxPosition: 0.05 },
            extreme: { multiplier: 0.25, maxPosition: 0.02 }
        };

        this.correlationMatrix = new Map(); // Cache for correlations
    }

    /**
     * Complete pre-trade risk assessment
     * @param {Object} tradeRequest - Trade request details
     * @returns {Promise<Object>} Risk assessment result
     */
    async preTradeRiskCheck(tradeRequest) {
        const {
            userId,
            symbol,
            action,
            quantity,
            leverage = 1,
            stopLoss,
            takeProfit,
            portfolioValue
        } = tradeRequest;

        const startTime = Date.now();
        const checks = [];

        // Run all risk checks in parallel
        const [
            dailyLimit,
            weeklyLimit,
            monthlyLimit,
            drawdown,
            positionSize,
            totalExposure,
            leverageCheck,
            riskReward,
            correlation,
            volatility,
            maxTrades,
            marketConditions
        ] = await Promise.all([
            this.checkDailyLimit(userId),
            this.checkWeeklyLimit(userId),
            this.checkMonthlyLimit(userId),
            this.checkDrawdown(userId),
            this.checkPositionSize(userId, quantity, portfolioValue),
            this.checkTotalExposure(userId, symbol, quantity, portfolioValue),
            this.checkLeverage(leverage, symbol),
            this.checkRiskReward(stopLoss, takeProfit, quantity),
            this.checkCorrelation(userId, symbol),
            this.checkVolatility(symbol),
            this.checkMaxTrades(userId),
            this.checkMarketConditions(symbol)
        ]);

        checks.push(dailyLimit, weeklyLimit, monthlyLimit, drawdown, positionSize,
                    totalExposure, leverageCheck, riskReward, correlation, 
                    volatility, maxTrades, marketConditions);

        const failedChecks = checks.filter(check => !check.passed);
        
        if (failedChecks.length > 0) {
            return {
                allowed: false,
                reason: failedChecks.map(c => c.reason).join('; '),
                failedChecks,
                timestamp: Date.now()
            };
        }

        // Calculate optimal position size using multiple methods
        const optimalSize = await this.calculateOptimalPositionSize({
            userId,
            symbol,
            quantity,
            portfolioValue,
            volatility: volatility.metrics,
            historicalData: await this.getHistoricalPerformance(userId)
        });

        // Calculate Value at Risk
        const varMetrics = await this.calculateVaR({
            userId,
            symbol,
            positionSize: optimalSize.recommended,
            confidence: 0.95
        });

        // Calculate expected shortfall
        const expectedShortfall = varMetrics.var95 * 1.14;

        // Calculate risk-adjusted return
        const riskAdjustedReturn = await this.calculateRiskAdjustedReturn({
            userId,
            symbol,
            expectedReturn: optimalSize.expectedReturn
        });

        const assessmentTime = Date.now() - startTime;

        logger.info(`Risk assessment completed for user ${userId} in ${assessmentTime}ms`, {
            symbol,
            action,
            checksPassed: checks.length - failedChecks.length,
            totalChecks: checks.length
        });

        return {
            allowed: true,
            metrics: {
                optimalPositionSize: optimalSize.recommended,
                minPositionSize: optimalSize.minimum,
                maxPositionSize: optimalSize.maximum,
                kellyFraction: optimalSize.kellyFraction,
                var95: varMetrics.var95,
                var99: varMetrics.var99,
                expectedShortfall,
                riskAdjustedReturn,
                riskScore: this.calculateRiskScore(checks),
                volatilityAdjustment: volatility.multiplier,
                confidence: 1 - (failedChecks.length / checks.length)
            },
            warnings: this.generateWarnings(checks),
            timestamp: Date.now()
        };
    }

    /**
     * Check daily loss limit
     */
    async checkDailyLimit(userId) {
        const today = new Date().toISOString().split('T')[0];
        const key = `daily_pnl:${userId}:${today}`;
        
        const dailyPnL = parseFloat(await redisManager.get(key) || 0);
        const portfolioValue = await this.getPortfolioValue(userId);
        const dailyLossPercent = Math.abs(dailyPnL) / portfolioValue;
        
        if (dailyLossPercent >= this.riskLimits.maxDailyLoss) {
            return {
                passed: false,
                reason: `Daily loss limit reached: ${(dailyLossPercent * 100).toFixed(2)}% > ${this.riskLimits.maxDailyLoss * 100}%`,
                current: dailyLossPercent,
                limit: this.riskLimits.maxDailyLoss
            };
        }
        
        return {
            passed: true,
            current: dailyLossPercent,
            limit: this.riskLimits.maxDailyLoss,
            remaining: this.riskLimits.maxDailyLoss - dailyLossPercent
        };
    }

    /**
     * Check weekly loss limit
     */
    async checkWeeklyLimit(userId) {
        const weekStart = this.getWeekStart();
        const key = `weekly_pnl:${userId}:${weekStart}`;
        
        const weeklyPnL = parseFloat(await redisManager.get(key) || 0);
        const portfolioValue = await this.getPortfolioValue(userId);
        const weeklyLossPercent = Math.abs(weeklyPnL) / portfolioValue;
        
        if (weeklyLossPercent >= this.riskLimits.maxWeeklyLoss) {
            return {
                passed: false,
                reason: `Weekly loss limit reached: ${(weeklyLossPercent * 100).toFixed(2)}%`,
                current: weeklyLossPercent,
                limit: this.riskLimits.maxWeeklyLoss
            };
        }
        
        return {
            passed: true,
            current: weeklyLossPercent,
            limit: this.riskLimits.maxWeeklyLoss,
            remaining: this.riskLimits.maxWeeklyLoss - weeklyLossPercent
        };
    }

    /**
     * Check monthly loss limit
     */
    async checkMonthlyLimit(userId) {
        const monthStart = this.getMonthStart();
        const key = `monthly_pnl:${userId}:${monthStart}`;
        
        const monthlyPnL = parseFloat(await redisManager.get(key) || 0);
        const portfolioValue = await this.getPortfolioValue(userId);
        const monthlyLossPercent = Math.abs(monthlyPnL) / portfolioValue;
        
        if (monthlyLossPercent >= this.riskLimits.maxMonthlyLoss) {
            return {
                passed: false,
                reason: `Monthly loss limit reached: ${(monthlyLossPercent * 100).toFixed(2)}%`,
                current: monthlyLossPercent,
                limit: this.riskLimits.maxMonthlyLoss
            };
        }
        
        return {
            passed: true,
            current: monthlyLossPercent,
            limit: this.riskLimits.maxMonthlyLoss,
            remaining: this.riskLimits.maxMonthlyLoss - monthlyLossPercent
        };
    }

    /**
     * Check maximum drawdown
     */
    async checkDrawdown(userId) {
        const key = `peak_portfolio:${userId}`;
        const peakValue = parseFloat(await redisManager.get(key) || 0);
        const currentValue = await this.getPortfolioValue(userId);
        
        if (peakValue > 0) {
            const drawdown = (peakValue - currentValue) / peakValue;
            
            if (drawdown >= this.riskLimits.maxDrawdown) {
                return {
                    passed: false,
                    reason: `Maximum drawdown exceeded: ${(drawdown * 100).toFixed(2)}% > ${this.riskLimits.maxDrawdown * 100}%`,
                    current: drawdown,
                    limit: this.riskLimits.maxDrawdown
                };
            }
            
            return {
                passed: true,
                current: drawdown,
                limit: this.riskLimits.maxDrawdown,
                remaining: this.riskLimits.maxDrawdown - drawdown
            };
        }
        
        return { passed: true };
    }

    /**
     * Check position size limits
     */
    async checkPositionSize(userId, requestedQuantity, portfolioValue) {
        const positionValue = requestedQuantity * await this.getAssetPrice('default');
        const positionPercent = positionValue / portfolioValue;
        
        if (positionPercent > this.riskLimits.maxPositionSize) {
            return {
                passed: false,
                reason: `Position size exceeds limit: ${(positionPercent * 100).toFixed(2)}% > ${this.riskLimits.maxPositionSize * 100}%`,
                current: positionPercent,
                limit: this.riskLimits.maxPositionSize
            };
        }
        
        return {
            passed: true,
            current: positionPercent,
            limit: this.riskLimits.maxPositionSize,
            remaining: this.riskLimits.maxPositionSize - positionPercent
        };
    }

    /**
     * Check total portfolio exposure
     */
    async checkTotalExposure(userId, newSymbol, newQuantity, portfolioValue) {
        const positions = await this.getOpenPositions(userId);
        const currentExposure = positions.reduce((sum, pos) => sum + (pos.quantity * pos.entryPrice), 0);
        const newExposure = newQuantity * await this.getAssetPrice(newSymbol);
        const totalExposure = currentExposure + newExposure;
        const exposurePercent = totalExposure / portfolioValue;
        
        if (exposurePercent > this.riskLimits.maxTotalExposure) {
            return {
                passed: false,
                reason: `Total exposure would exceed limit: ${(exposurePercent * 100).toFixed(2)}% > ${this.riskLimits.maxTotalExposure * 100}%`,
                current: exposurePercent,
                limit: this.riskLimits.maxTotalExposure
            };
        }
        
        return {
            passed: true,
            current: exposurePercent,
            limit: this.riskLimits.maxTotalExposure,
            remaining: this.riskLimits.maxTotalExposure - exposurePercent
        };
    }

    /**
     * Check leverage limits
     */
    async checkLeverage(leverage, symbol) {
        const maxLeverage = this.getSymbolMaxLeverage(symbol);
        const effectiveLeverage = Math.min(leverage, maxLeverage);
        
        if (effectiveLeverage > this.riskLimits.maxLeverage) {
            return {
                passed: false,
                reason: `Leverage ${effectiveLeverage}x exceeds maximum ${this.riskLimits.maxLeverage}x`,
                current: effectiveLeverage,
                limit: this.riskLimits.maxLeverage
            };
        }
        
        return {
            passed: true,
            current: effectiveLeverage,
            limit: this.riskLimits.maxLeverage,
            recommended: Math.min(3, effectiveLeverage) // Conservative recommendation
        };
    }

    /**
     * Check risk-reward ratio
     */
    async checkRiskReward(stopLoss, takeProfit, quantity) {
        if (!stopLoss || !takeProfit) {
            return { passed: true, warning: 'No SL/TP set' };
        }
        
        const risk = Math.abs(stopLoss);
        const reward = Math.abs(takeProfit);
        const ratio = reward / risk;
        
        if (ratio < this.riskLimits.minRiskReward) {
            return {
                passed: false,
                reason: `Risk-reward ratio too low: 1:${ratio.toFixed(2)} (minimum 1:${this.riskLimits.minRiskReward})`,
                current: ratio,
                limit: this.riskLimits.minRiskReward
            };
        }
        
        return {
            passed: true,
            current: ratio,
            limit: this.riskLimits.minRiskReward,
            recommendation: ratio > 3 ? 'Excellent' : ratio > 2 ? 'Good' : 'Acceptable'
        };
    }

    /**
     * Check correlation with existing positions
     */
    async checkCorrelation(userId, newSymbol) {
        const positions = await this.getOpenPositions(userId);
        
        for (const position of positions) {
            const correlation = await this.getAssetCorrelation(newSymbol, position.symbol);
            
            if (Math.abs(correlation) > this.riskLimits.maxCorrelation) {
                return {
                    passed: false,
                    reason: `High correlation (${correlation.toFixed(2)}) with existing position ${position.symbol}`,
                    current: Math.abs(correlation),
                    limit: this.riskLimits.maxCorrelation,
                    correlatedSymbol: position.symbol
                };
            }
        }
        
        return { passed: true };
    }

    /**
     * Check volatility conditions
     */
    async checkVolatility(symbol) {
        const volatility = await this.getVolatility(symbol);
        const regime = this.getVolatilityRegime(volatility);
        const scale = this.volatilityScales[regime];
        
        if (regime === 'extreme') {
            return {
                passed: false,
                reason: `Extreme volatility detected: ${(volatility * 100).toFixed(2)}%`,
                current: volatility,
                regime,
                multiplier: scale.multiplier
            };
        }
        
        return {
            passed: true,
            current: volatility,
            regime,
            multiplier: scale.multiplier,
            maxPosition: scale.maxPosition
        };
    }

    /**
     * Check maximum trades per day
     */
    async checkMaxTrades(userId) {
        const today = new Date().toISOString().split('T')[0];
        const key = `daily_trades:${userId}:${today}`;
        
        const tradeCount = parseInt(await redisManager.get(key) || 0);
        
        if (tradeCount >= this.riskLimits.maxDailyTrades) {
            return {
                passed: false,
                reason: `Daily trade limit reached: ${tradeCount}/${this.riskLimits.maxDailyTrades}`,
                current: tradeCount,
                limit: this.riskLimits.maxDailyTrades
            };
        }
        
        return {
            passed: true,
            current: tradeCount,
            limit: this.riskLimits.maxDailyTrades,
            remaining: this.riskLimits.maxDailyTrades - tradeCount
        };
    }

    /**
     * Check market conditions (spread, liquidity, etc.)
     */
    async checkMarketConditions(symbol) {
        const spread = await this.getCurrentSpread(symbol);
        const slippage = await this.getExpectedSlippage(symbol);
        const liquidity = await this.getLiquidityDepth(symbol);
        
        const issues = [];
        
        if (spread > this.riskLimits.maxSpread) {
            issues.push(`High spread: ${(spread * 100).toFixed(2)}%`);
        }
        
        if (slippage > this.riskLimits.maxSlippage) {
            issues.push(`High slippage risk: ${(slippage * 100).toFixed(2)}%`);
        }
        
        if (liquidity < 100000) { // Less than $100k liquidity
            issues.push(`Low liquidity: $${(liquidity / 1000).toFixed(0)}k`);
        }
        
        if (issues.length > 0) {
            return {
                passed: false,
                reason: issues.join('; '),
                spread,
                slippage,
                liquidity
            };
        }
        
        return {
            passed: true,
            spread,
            slippage,
            liquidity,
            condition: spread < 0.001 ? 'Excellent' : 'Normal'
        };
    }

    /**
     * Calculate optimal position size using Kelly Criterion + Volatility Adjustment
     */
    async calculateOptimalPositionSize({
        userId,
        symbol,
        quantity,
        portfolioValue,
        volatility,
        historicalData
    }) {
        // Kelly Criterion calculation
        const winRate = historicalData.winRate || 0.55;
        const avgWin = historicalData.avgWin || 0.02;
        const avgLoss = historicalData.avgLoss || 0.01;
        
        const b = avgWin / avgLoss;
        const p = winRate;
        const q = 1 - p;
        
        let kellyFraction = (p * b - q) / b;
        
        // Conservative Kelly (use fraction of Kelly)
        const kellyMultiplier = 0.25; // Use 25% of Kelly
        kellyFraction = Math.max(0, Math.min(kellyFraction * kellyMultiplier, 0.25));
        
        // Volatility adjustment
        const volatilityMultiplier = volatility.multiplier || 1;
        const adjustedKelly = kellyFraction * volatilityMultiplier;
        
        // Calculate position sizes
        const basePosition = portfolioValue * adjustedKelly;
        const maxPosition = portfolioValue * this.riskLimits.maxPositionSize;
        const minPosition = Math.min(basePosition * 0.5, 100); // Minimum $100
        
        const recommended = Math.min(basePosition, maxPosition);
        const expectedReturn = recommended * (winRate * avgWin - (1 - winRate) * avgLoss);
        
        return {
            recommended,
            minimum: minPosition,
            maximum: maxPosition,
            kellyFraction: adjustedKelly,
            expectedReturn,
            basePosition,
            winRate,
            avgWin,
            avgLoss
        };
    }

    /**
     * Calculate Value at Risk (VaR)
     */
    async calculateVaR({ userId, symbol, positionSize, confidence = 0.95 }) {
        // Get historical returns
        const returns = await this.getHistoricalReturns(symbol, 252); // 1 year
        
        if (returns.length === 0) {
            // Default VaR if no historical data
            const defaultVar = positionSize * 0.02;
            return {
                var95: defaultVar,
                var99: defaultVar * 1.5,
                expectedShortfall: defaultVar * 1.2
            };
        }
        
        // Sort returns
        const sortedReturns = [...returns].sort((a, b) => a - b);
        
        // Calculate VaR at confidence level
        const varIndex = Math.floor((1 - confidence) * sortedReturns.length);
        const var95 = Math.abs(sortedReturns[varIndex]) * positionSize;
        
        // Calculate VaR at 99% confidence
        const var99Index = Math.floor(0.01 * sortedReturns.length);
        const var99 = Math.abs(sortedReturns[var99Index]) * positionSize;
        
        // Calculate Expected Shortfall (Conditional VaR)
        const tailReturns = sortedReturns.slice(0, varIndex);
        const expectedShortfall = Math.abs(tailReturns.reduce((a, b) => a + b, 0) / tailReturns.length) * positionSize;
        
        // Calculate volatility-adjusted VaR
        const volatility = await this.getVolatility(symbol);
        const volatilityVar = positionSize * 1.645 * volatility;
        
        return {
            var95,
            var99,
            expectedShortfall,
            volatilityVar,
            confidence,
            positionSize
        };
    }

    /**
     * Calculate risk-adjusted return
     */
    async calculateRiskAdjustedReturn({ userId, symbol, expectedReturn }) {
        const volatility = await this.getVolatility(symbol);
        const sharpeRatio = expectedReturn / (volatility + 0.0001);
        
        // Calculate Sortino Ratio (downside deviation only)
        const returns = await this.getHistoricalReturns(symbol, 126); // 6 months
        const negativeReturns = returns.filter(r => r < 0);
        const downsideDeviation = this.calculateStdDev(negativeReturns);
        const sortinoRatio = expectedReturn / (downsideDeviation + 0.0001);
        
        // Calculate Calmar Ratio
        const maxDrawdown = await this.getMaxDrawdown(symbol);
        const calmarRatio = (expectedReturn * 12) / (maxDrawdown + 0.0001); // Annualized
        
        return {
            sharpeRatio,
            sortinoRatio,
            calmarRatio,
            riskAdjustedScore: (sharpeRatio + sortinoRatio + calmarRatio) / 3,
            rating: this.getRiskRating(sharpeRatio)
        };
    }

    /**
     * Calculate overall risk score (0-100)
     */
    calculateRiskScore(checks) {
        let score = 0;
        let totalWeight = 0;
        
        const weights = {
            dailyLimit: 15,
            weeklyLimit: 10,
            monthlyLimit: 10,
            drawdown: 20,
            positionSize: 15,
            totalExposure: 10,
            leverage: 5,
            riskReward: 5,
            correlation: 5,
            volatility: 5
        };
        
        for (const check of checks) {
            const weight = weights[check.type] || 5;
            totalWeight += weight;
            
            if (check.passed) {
                const remainingPercent = (check.remaining || 1) / (check.limit || 1);
                score += weight * Math.min(remainingPercent, 1);
            }
        }
        
        const normalizedScore = (score / totalWeight) * 100;
        
        return {
            score: Math.round(normalizedScore),
            level: this.getRiskLevel(normalizedScore),
            interpretation: this.interpretRiskScore(normalizedScore)
        };
    }

    /**
     * Generate warnings based on risk checks
     */
    generateWarnings(checks) {
        const warnings = [];
        
        for (const check of checks) {
            if (check.passed && check.remaining && check.remaining < 0.2) {
                warnings.push({
                    type: check.type,
                    message: `${check.type}: Only ${(check.remaining * 100).toFixed(1)}% remaining`,
                    severity: 'medium'
                });
            }
            
            if (check.warning) {
                warnings.push({
                    type: check.type,
                    message: check.warning,
                    severity: 'low'
                });
            }
        }
        
        return warnings;
    }

    /**
     * Update risk metrics after trade execution
     */
    async updateRiskMetrics(userId, trade) {
        const today = new Date().toISOString().split('T')[0];
        const weekStart = this.getWeekStart();
        const monthStart = this.getMonthStart();
        
        // Update daily P&L
        const dailyKey = `daily_pnl:${userId}:${today}`;
        const currentDaily = parseFloat(await redisManager.get(dailyKey) || 0);
        await redisManager.set(dailyKey, currentDaily + trade.pnl, 86400);
        
        // Update weekly P&L
        const weeklyKey = `weekly_pnl:${userId}:${weekStart}`;
        const currentWeekly = parseFloat(await redisManager.get(weeklyKey) || 0);
        await redisManager.set(weeklyKey, currentWeekly + trade.pnl, 604800);
        
        // Update monthly P&L
        const monthlyKey = `monthly_pnl:${userId}:${monthStart}`;
        const currentMonthly = parseFloat(await redisManager.get(monthlyKey) || 0);
        await redisManager.set(monthlyKey, currentMonthly + trade.pnl, 2592000);
        
        // Update daily trade count
        const tradeCountKey = `daily_trades:${userId}:${today}`;
        const currentCount = parseInt(await redisManager.get(tradeCountKey) || 0);
        await redisManager.set(tradeCountKey, currentCount + 1, 86400);
        
        // Update peak portfolio
        const portfolioValue = await this.getPortfolioValue(userId);
        const peakKey = `peak_portfolio:${userId}`;
        const peakValue = parseFloat(await redisManager.get(peakKey) || 0);
        
        if (portfolioValue > peakValue) {
            await redisManager.set(peakKey, portfolioValue);
        }
        
        logger.info(`Risk metrics updated for user ${userId}`, {
            tradePnL: trade.pnl,
            dailyPnL: currentDaily + trade.pnl,
            portfolioValue
        });
    }

    /**
     * Get current portfolio value
     */
    async getPortfolioValue(userId) {
        const user = await User.findById(userId);
        const balance = user?.metadata?.get('balance') || 10000;
        const positions = await this.getOpenPositions(userId);
        
        let positionValue = 0;
        for (const position of positions) {
            const currentPrice = await this.getAssetPrice(position.symbol);
            positionValue += currentPrice * position.quantity;
        }
        
        return balance + positionValue;
    }

    /**
     * Get open positions for user
     */
    async getOpenPositions(userId) {
        return await Trade.find({ userId, status: 'OPEN' });
    }

    /**
     * Get asset price (with caching)
     */
    async getAssetPrice(symbol) {
        const cacheKey = `price:${symbol}`;
        let price = await redisManager.get(cacheKey);
        
        if (!price) {
            // Fetch from broker
            price = 100; // Placeholder
            await redisManager.set(cacheKey, price, 1);
        }
        
        return price;
    }

    /**
     * Get volatility for symbol
     */
    async getVolatility(symbol) {
        const cacheKey = `volatility:${symbol}`;
        let volatility = await redisManager.get(cacheKey);
        
        if (!volatility) {
            // Calculate from historical data
            volatility = 0.02; // 2% default
            await redisManager.set(cacheKey, volatility, 3600);
        }
        
        return volatility;
    }

    /**
     * Get volatility regime
     */
    getVolatilityRegime(volatility) {
        if (volatility > 0.05) return 'extreme';
        if (volatility > 0.03) return 'high';
        if (volatility > 0.01) return 'normal';
        return 'low';
    }

    /**
     * Get asset correlation
     */
    async getAssetCorrelation(symbol1, symbol2) {
        const cacheKey = `correlation:${symbol1}:${symbol2}`;
        let correlation = this.correlationMatrix.get(cacheKey);
        
        if (!correlation) {
            // Calculate from historical data
            correlation = Math.random() * 0.6 - 0.3; // Placeholder
            this.correlationMatrix.set(cacheKey, correlation);
            await redisManager.set(cacheKey, correlation, 86400);
        }
        
        return correlation;
    }

    /**
     * Get historical returns for symbol
     */
    async getHistoricalReturns(symbol, days) {
        const cacheKey = `returns:${symbol}:${days}`;
        let returns = await redisManager.get(cacheKey);
        
        if (!returns) {
            // Generate sample returns (in production, fetch from database)
            returns = Array(days).fill().map(() => (Math.random() - 0.5) * 0.03);
            await redisManager.set(cacheKey, returns, 3600);
        }
        
        return returns;
    }

    /**
     * Get max drawdown for symbol
     */
    async getMaxDrawdown(symbol) {
        const returns = await this.getHistoricalReturns(symbol, 252);
        let peak = 1;
        let maxDrawdown = 0;
        let equity = 1;
        
        for (const ret of returns) {
            equity *= (1 + ret);
            if (equity > peak) peak = equity;
            const drawdown = (peak - equity) / peak;
            if (drawdown > maxDrawdown) maxDrawdown = drawdown;
        }
        
        return maxDrawdown;
    }

    /**
     * Get current spread
     */
    async getCurrentSpread(symbol) {
        // In production, fetch from broker
        return 0.0005; // 0.05% spread
    }

    /**
     * Get expected slippage
     */
    async getExpectedSlippage(symbol) {
        // In production, calculate from order book
        return 0.001; // 0.1% slippage
    }

    /**
     * Get liquidity depth
     */
    async getLiquidityDepth(symbol) {
        // In production, get from order book
        return 1000000; // $1M liquidity
    }

    /**
     * Get symbol max leverage
     */
    getSymbolMaxLeverage(symbol) {
        if (symbol.endsWith('USDT')) return 10;
        if (['EURUSD', 'GBPUSD'].includes(symbol)) return 30;
        return 5;
    }

    /**
     * Get week start date
     */
    getWeekStart() {
        const date = new Date();
        const day = date.getDay();
        const diff = date.getDate() - day + (day === 0 ? -6 : 1);
        return new Date(date.setDate(diff)).toISOString().split('T')[0];
    }

    /**
     * Get month start date
     */
    getMonthStart() {
        const date = new Date();
        return new Date(date.getFullYear(), date.getMonth(), 1).toISOString().split('T')[0];
    }

    /**
     * Calculate standard deviation
     */
    calculateStdDev(values) {
        const mean = values.reduce((a, b) => a + b, 0) / values.length;
        const variance = values.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / values.length;
        return Math.sqrt(variance);
    }

    /**
     * Get risk rating based on Sharpe ratio
     */
    getRiskRating(sharpeRatio) {
        if (sharpeRatio > 2) return 'Excellent';
        if (sharpeRatio > 1.5) return 'Good';
        if (sharpeRatio > 1) return 'Average';
        if (sharpeRatio > 0.5) return 'Poor';
        return 'Very Poor';
    }

    /**
     * Get risk level from score
     */
    getRiskLevel(score) {
        if (score >= 80) return 'Very Low';
        if (score >= 60) return 'Low';
        if (score >= 40) return 'Medium';
        if (score >= 20) return 'High';
        return 'Very High';
    }

    /**
     * Interpret risk score
     */
    interpretRiskScore(score) {
        if (score >= 80) return 'Aggressive trading allowed';
        if (score >= 60) return 'Normal trading allowed';
        if (score >= 40) return 'Reduced position sizes recommended';
        if (score >= 20) return 'Only conservative trades allowed';
        return 'Trading halted - risk limits exceeded';
    }
}

module.exports = { RiskManager };