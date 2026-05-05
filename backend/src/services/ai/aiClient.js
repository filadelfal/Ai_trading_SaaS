/**
 * AI Client - Communication with Python AI Engine
 * Handles all AI model interactions, signal fetching, and prediction caching
 */
const axios = require('axios');
const { redisManager } = require('../../config/redis');
const { logger } = require('../../utils/logger');

class AIClient {
    constructor() {
        this.baseURL = process.env.AI_ENGINE_URL || 'http://ai-engine:8000';
        this.client = axios.create({
            baseURL: this.baseURL,
            timeout: 5000,
            headers: {
                'Content-Type': 'application/json',
                'X-API-Key': process.env.AI_API_KEY
            }
        });
        this.cacheTTL = 5; // 5 seconds cache for real-time signals
    }

    /**
     * Get trading signal for a symbol
     * @param {string} symbol - Trading symbol (e.g., BTCUSDT, EURUSD)
     * @param {string} timeframe - Timeframe (1m, 5m, 1h, 4h, 1d)
     * @returns {Promise<Object>} Signal object with prediction
     */
    async getSignal(symbol, timeframe = '1h') {
        const cacheKey = `ai_signal:${symbol}:${timeframe}`;
        
        // Check cache first
        const cached = await redisManager.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < this.cacheTTL * 1000) {
            return cached.signal;
        }

        try {
            const response = await this.client.post('/predict', {
                symbol: symbol.toUpperCase(),
                timeframe
            });

            const signal = {
                signal: response.data.prediction?.signal || 'HOLD',
                confidence: response.data.prediction?.confidence || 0.5,
                entryPrice: response.data.prediction?.price_target,
                stopLoss: response.data.prediction?.stop_loss,
                takeProfit: response.data.prediction?.take_profit,
                volatility: response.data.prediction?.volatility,
                marketContext: response.data.market_context,
                timestamp: Date.now()
            };

            // Cache the result
            await redisManager.set(cacheKey, {
                signal,
                timestamp: Date.now()
            }, this.cacheTTL);

            return signal;

        } catch (error) {
            logger.error(`AI signal error for ${symbol}:`, error.message);
            
            // Return fallback signal
            return {
                signal: 'HOLD',
                confidence: 0.5,
                error: 'AI service unavailable',
                timestamp: Date.now()
            };
        }
    }

    /**
     * Get multi-timeframe analysis
     * @param {string} symbol - Trading symbol
     * @returns {Promise<Object>} Aggregated signals across timeframes
     */
    async getAggregatedSignal(symbol) {
        const cacheKey = `ai_aggregated:${symbol}`;
        
        const cached = await redisManager.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < 10000) {
            return cached.signal;
        }

        try {
            const response = await this.client.post('/predict/aggregated', {
                symbol: symbol.toUpperCase()
            });

            const signal = {
                signal: response.data.signal,
                confidence: response.data.confidence,
                momentum: response.data.momentum,
                timeframeSignals: response.data.timeframe_signals,
                timestamp: Date.now()
            };

            await redisManager.set(cacheKey, {
                signal,
                timestamp: Date.now()
            }, 10);

            return signal;

        } catch (error) {
            logger.error(`Aggregated signal error for ${symbol}:`, error.message);
            return await this.getSignal(symbol);
        }
    }

    /**
     * Get market analysis with SMC concepts
     * @param {string} symbol - Trading symbol
     * @returns {Promise<Object>} SMC analysis
     */
    async getSMCAnalysis(symbol) {
        try {
            const response = await this.client.get(`/smc/analyze/${symbol}`);
            
            return {
                structure: response.data.structure,
                orderBlocks: response.data.order_blocks,
                liquidityZones: response.data.liquidity_zones,
                bosChoch: response.data.bos_choch,
                fvg: response.data.fvg,
                timestamp: Date.now()
            };

        } catch (error) {
            logger.error(`SMC analysis error for ${symbol}:`, error.message);
            return null;
        }
    }

    /**
     * Get risk prediction for position sizing
     * @param {string} symbol - Trading symbol
     * @param {number} positionSize - Proposed position size
     * @param {number} stopLoss - Stop loss price
     * @returns {Promise<Object>} Risk metrics
     */
    async getRiskPrediction(symbol, positionSize, stopLoss) {
        try {
            const response = await this.client.post('/risk/predict', {
                symbol: symbol.toUpperCase(),
                position_size: positionSize,
                stop_loss: stopLoss
            });

            return {
                var95: response.data.var_95,
                var99: response.data.var_99,
                expectedShortfall: response.data.expected_shortfall,
                maxPositionSize: response.data.max_position_size,
                kellyFraction: response.data.kelly_fraction,
                riskScore: response.data.risk_score,
                timestamp: Date.now()
            };

        } catch (error) {
            logger.error(`Risk prediction error:`, error.message);
            return null;
        }
    }

    /**
     * Run backtest with current model
     * @param {Object} params - Backtest parameters
     * @returns {Promise<Object>} Backtest results
     */
    async runBacktest(params) {
        try {
            const response = await this.client.post('/backtest', {
                symbol: params.symbol,
                start_date: params.startDate,
                end_date: params.endDate,
                initial_capital: params.initialCapital || 10000,
                risk_per_trade: params.riskPerTrade || 0.02
            });

            return {
                totalReturn: response.data.total_return,
                sharpeRatio: response.data.sharpe_ratio,
                maxDrawdown: response.data.max_drawdown,
                winRate: response.data.win_rate,
                totalTrades: response.data.total_trades,
                profitFactor: response.data.profit_factor,
                equityCurve: response.data.equity_curve,
                trades: response.data.trades,
                timestamp: Date.now()
            };

        } catch (error) {
            logger.error(`Backtest error:`, error.message);
            return null;
        }
    }

    /**
     * Get market sentiment analysis
     * @param {string} symbol - Trading symbol
     * @returns {Promise<Object>} Sentiment analysis
     */
    async getSentiment(symbol) {
        const cacheKey = `ai_sentiment:${symbol}`;
        
        const cached = await redisManager.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < 300000) { // 5 minutes cache
            return cached.sentiment;
        }

        try {
            const response = await this.client.get(`/sentiment/${symbol}`);
            
            const sentiment = {
                overall: response.data.overall,
                bullish: response.data.bullish_percentage,
                bearish: response.data.bearish_percentage,
                neutral: response.data.neutral_percentage,
                fearGreedIndex: response.data.fear_greed_index,
                socialMentions: response.data.social_mentions,
                timestamp: Date.now()
            };

            await redisManager.set(cacheKey, {
                sentiment,
                timestamp: Date.now()
            }, 300);

            return sentiment;

        } catch (error) {
            logger.error(`Sentiment error for ${symbol}:`, error.message);
            return null;
        }
    }

    /**
     * Stream real-time predictions via WebSocket
     * @param {string} symbol - Trading symbol
     * @param {Function} callback - Callback for predictions
     */
    async streamPredictions(symbol, callback) {
        const ws = new WebSocket(`${this.baseURL.replace('http', 'ws')}/ws/predictions`);
        
        ws.on('open', () => {
            ws.send(JSON.stringify({ symbol: symbol.toUpperCase() }));
        });

        ws.on('message', (data) => {
            const prediction = JSON.parse(data);
            callback(prediction);
        });

        ws.on('error', (error) => {
            logger.error(`WebSocket error for ${symbol}:`, error);
        });

        return ws;
    }

    /**
     * Check AI engine health
     * @returns {Promise<boolean>} Health status
     */
    async healthCheck() {
        try {
            const response = await this.client.get('/health');
            return response.data.status === 'healthy';
        } catch (error) {
            logger.error('AI engine health check failed:', error.message);
            return false;
        }
    }

    /**
     * Get model performance metrics
     * @returns {Promise<Object>} Model metrics
     */
    async getModelMetrics() {
        try {
            const response = await this.client.get('/metrics');
            return {
                accuracy: response.data.accuracy,
                sharpeRatio: response.data.sharpe_ratio,
                winRate: response.data.win_rate,
                lastTraining: response.data.last_training,
                modelVersion: response.data.model_version,
                timestamp: Date.now()
            };
        } catch (error) {
            logger.error('Model metrics error:', error.message);
            return null;
        }
    }
}

module.exports = { AIClient };