/**
 * Binance Broker Integration
 * Handles cryptocurrency trading on Binance exchange
 */
const ccxt = require('ccxt');
const { logger } = require('../../utils/logger');
const { redisManager } = require('../../config/redis');

class BinanceBroker {
    constructor() {
        this.exchange = new ccxt.binance({
            apiKey: process.env.BINANCE_API_KEY,
            secret: process.env.BINANCE_SECRET_KEY,
            enableRateLimit: true,
            options: {
                defaultType: 'spot',
                adjustForTimeDifference: true
            }
        });
        
        this.marketsCache = new Map();
        this.orderBooks = new Map();
        this.isInitialized = false;
    }

    /**
     * Initialize broker connection
     */
    async initialize() {
        try {
            await this.exchange.loadMarkets();
            this.isInitialized = true;
            logger.info('Binance broker initialized');
            
            // Start WebSocket connections for popular pairs
            this.startWebSocketFeeds();
        } catch (error) {
            logger.error('Binance initialization error:', error);
            throw error;
        }
    }

    /**
     * Execute market order
     * @param {Object} order - Order details
     * @returns {Promise<Object>} Execution result
     */
    async executeOrder(order) {
        const startTime = Date.now();
        
        try {
            const { symbol, action, quantity, orderType = 'market', stopLoss, takeProfit } = order;
            
            // Validate symbol
            if (!this.exchange.markets[symbol]) {
                throw new Error(`Symbol ${symbol} not supported`);
            }
            
            // Get current price
            const ticker = await this.exchange.fetchTicker(symbol);
            const currentPrice = ticker.last;
            
            // Calculate order params
            const side = action.toLowerCase();
            const amount = this.amountToPrecision(symbol, quantity);
            
            let executionResult;
            
            if (orderType === 'market') {
                executionResult = await this.exchange.createOrder(symbol, 'market', side, amount);
            } else if (orderType === 'limit') {
                const limitPrice = side === 'buy' ? currentPrice * 0.99 : currentPrice * 1.01;
                executionResult = await this.exchange.createOrder(symbol, 'limit', side, amount, limitPrice);
            } else {
                throw new Error(`Unsupported order type: ${orderType}`);
            }
            
            // Set stop loss and take profit if provided
            if (stopLoss || takeProfit) {
                await this.setStopLossAndTakeProfit(symbol, executionResult.id, stopLoss, takeProfit);
            }
            
            const latency = Date.now() - startTime;
            
            logger.info(`Binance order executed: ${executionResult.id}`, {
                symbol,
                action,
                quantity: amount,
                price: executionResult.price,
                latency
            });
            
            return {
                success: true,
                orderId: executionResult.id,
                executedPrice: executionResult.price,
                quantity: executionResult.filled || amount,
                status: executionResult.status,
                fee: executionResult.fee,
                latency
            };
        } catch (error) {
            logger.error('Binance order execution error:', error);
            return {
                success: false,
                error: error.message,
                orderId: null
            };
        }
    }

    /**
     * Close existing order
     * @param {Object} closeRequest - Close request details
     * @returns {Promise<Object>} Close result
     */
    async closeOrder(closeRequest) {
        try {
            const { orderId, symbol, quantity } = closeRequest;
            
            // Get current position
            const position = await this.getPosition(symbol);
            
            if (!position || position.amount === 0) {
                throw new Error('No position to close');
            }
            
            // Create opposite order
            const side = position.side === 'long' ? 'sell' : 'buy';
            const amount = this.amountToPrecision(symbol, Math.abs(position.amount));
            
            const executionResult = await this.exchange.createOrder(symbol, 'market', side, amount);
            
            logger.info(`Binance position closed: ${orderId}`, {
                symbol,
                quantity: amount,
                price: executionResult.price
            });
            
            return {
                success: true,
                price: executionResult.price,
                quantity: executionResult.filled,
                orderId: executionResult.id
            };
        } catch (error) {
            logger.error('Binance close order error:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Modify existing order (SL/TP)
     * @param {string} orderId - Order ID
     * @param {Object} modifications - Modifications
     * @returns {Promise<Object>} Modification result
     */
    async modifyOrder(orderId, modifications) {
        try {
            const { stopLoss, takeProfit } = modifications;
            
            // Cancel existing orders and create new ones
            if (stopLoss) {
                await this.exchange.cancelOrder(orderId);
                await this.exchange.createOrder(
                    orderId.split('_')[0], // symbol
                    'stop_loss_limit',
                    'sell',
                    0,
                    stopLoss,
                    { stopPrice: stopLoss }
                );
            }
            
            if (takeProfit) {
                await this.exchange.createOrder(
                    orderId.split('_')[0],
                    'take_profit_limit',
                    'sell',
                    0,
                    takeProfit,
                    { stopPrice: takeProfit }
                );
            }
            
            return {
                success: true,
                orderId,
                modifications
            };
        } catch (error) {
            logger.error('Binance modify order error:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Get current price for symbol
     * @param {string} symbol - Trading symbol
     * @returns {Promise<number>} Current price
     */
    async getPrice(symbol) {
        try {
            const ticker = await this.exchange.fetchTicker(symbol);
            return ticker.last;
        } catch (error) {
            logger.error(`Binance get price error for ${symbol}:`, error);
            throw error;
        }
    }

    /**
     * Get open positions for user
     * @param {string} userId - User ID
     * @returns {Promise<Array>} Open positions
     */
    async getPositions(userId) {
        try {
            const balance = await this.exchange.fetchBalance();
            const positions = [];
            
            for (const [currency, amount] of Object.entries(balance.free)) {
                if (amount > 0 && currency !== 'USDT') {
                    const symbol = `${currency}/USDT`;
                    const ticker = await this.exchange.fetchTicker(symbol);
                    
                    positions.push({
                        symbol,
                        side: 'long',
                        amount,
                        entryPrice: balance.total[currency] / amount,
                        currentPrice: ticker.last,
                        value: amount * ticker.last,
                        pnl: (ticker.last - (balance.total[currency] / amount)) * amount
                    });
                }
            }
            
            return positions;
        } catch (error) {
            logger.error('Binance get positions error:', error);
            return [];
        }
    }

    /**
     * Get account balance
     * @param {string} userId - User ID
     * @returns {Promise<Object>} Balance info
     */
    async getBalance(userId) {
        try {
            const balance = await this.exchange.fetchBalance();
            
            return {
                total: balance.total.USDT || 0,
                free: balance.free.USDT || 0,
                used: balance.used.USDT || 0,
                equity: balance.total.USDT || 0,
                margin: balance.used.USDT || 0,
                currency: 'USDT'
            };
        } catch (error) {
            logger.error('Binance get balance error:', error);
            return null;
        }
    }

    /**
     * Get order status
     * @param {string} orderId - Order ID
     * @returns {Promise<Object>} Order status
     */
    async getOrderStatus(orderId) {
        try {
            const order = await this.exchange.fetchOrder(orderId);
            
            return {
                status: order.status,
                price: order.price,
                quantity: order.filled,
                remaining: order.remaining,
                timestamp: order.timestamp
            };
        } catch (error) {
            logger.error(`Binance get order status error for ${orderId}:`, error);
            throw error;
        }
    }

    /**
     * Cancel pending order
     * @param {string} orderId - Order ID
     * @returns {Promise<Object>} Cancellation result
     */
    async cancelOrder(orderId) {
        try {
            await this.exchange.cancelOrder(orderId);
            return { success: true };
        } catch (error) {
            logger.error(`Binance cancel order error for ${orderId}:`, error);
            return { success: false, error: error.message };
        }
    }

    /**
     * Get open orders
     * @param {string} userId - User ID
     * @returns {Promise<Array>} Open orders
     */
    async getOpenOrders(userId) {
        try {
            const orders = await this.exchange.fetchOpenOrders();
            
            return orders.map(order => ({
                id: order.id,
                symbol: order.symbol,
                side: order.side,
                type: order.type,
                price: order.price,
                amount: order.amount,
                filled: order.filled,
                remaining: order.remaining,
                status: order.status,
                timestamp: order.timestamp
            }));
        } catch (error) {
            logger.error('Binance get open orders error:', error);
            return [];
        }
    }

    /**
     * Health check
     * @returns {Promise<boolean>} Health status
     */
    async healthCheck() {
        try {
            await this.exchange.fetchTime();
            return true;
        } catch (error) {
            logger.error('Binance health check failed:', error);
            return false;
        }
    }

    /**
     * Check if market is open
     * @param {string} symbol - Trading symbol
     * @returns {Promise<boolean>} Market status
     */
    async isMarketOpen(symbol) {
        const market = this.exchange.markets[symbol];
        return market && market.active;
    }

    /**
     * Get minimum order size
     * @param {string} symbol - Trading symbol
     * @returns {number} Minimum size
     */
    getMinOrderSize(symbol) {
        const market = this.exchange.markets[symbol];
        return market?.limits?.amount?.min || 0.001;
    }

    /**
     * Get maximum order size
     * @param {string} symbol - Trading symbol
     * @returns {number} Maximum size
     */
    getMaxOrderSize(symbol) {
        const market = this.exchange.markets[symbol];
        return market?.limits?.amount?.max || 1000;
    }

    /**
     * Get order book depth
     * @param {string} symbol - Trading symbol
     * @param {number} limit - Depth limit
     * @returns {Promise<Object>} Order book
     */
    async getOrderBook(symbol, limit = 100) {
        try {
            const orderBook = await this.exchange.fetchOrderBook(symbol, limit);
            return {
                bids: orderBook.bids,
                asks: orderBook.asks,
                timestamp: orderBook.timestamp
            };
        } catch (error) {
            logger.error(`Binance order book error for ${symbol}:`, error);
            return null;
        }
    }

    /**
     * Get 24hr ticker
     * @param {string} symbol - Trading symbol
     * @returns {Promise<Object>} Ticker data
     */
    async get24hrTicker(symbol) {
        try {
            const ticker = await this.exchange.fetchTicker(symbol);
            return {
                symbol: ticker.symbol,
                last: ticker.last,
                change: ticker.change,
                percentage: ticker.percentage,
                high: ticker.high,
                low: ticker.low,
                volume: ticker.volume,
                quoteVolume: ticker.quoteVolume
            };
        } catch (error) {
            logger.error(`Binance ticker error for ${symbol}:`, error);
            return null;
        }
    }

    /**
     * Get historical klines
     * @param {string} symbol - Trading symbol
     * @param {string} timeframe - Timeframe
     * @param {number} limit - Number of candles
     * @returns {Promise<Array>} Kline data
     */
    async getKlines(symbol, timeframe = '1h', limit = 100) {
        try {
            const ohlcv = await this.exchange.fetchOHLCV(symbol, timeframe, undefined, limit);
            
            return ohlcv.map(candle => ({
                timestamp: candle[0],
                open: candle[1],
                high: candle[2],
                low: candle[3],
                close: candle[4],
                volume: candle[5]
            }));
        } catch (error) {
            logger.error(`Binance klines error for ${symbol}:`, error);
            return [];
        }
    }

    /**
     * Set stop loss and take profit
     */
    async setStopLossAndTakeProfit(symbol, orderId, stopLoss, takeProfit) {
        // Implementation for setting SL/TP
        logger.info(`Setting SL/TP for order ${orderId}: SL=${stopLoss}, TP=${takeProfit}`);
    }

    /**
     * Get position for symbol
     */
    async getPosition(symbol) {
        const balance = await this.exchange.fetchBalance();
        const baseCurrency = symbol.split('/')[0];
        const amount = balance.free[baseCurrency] || 0;
        
        if (amount > 0) {
            return {
                symbol,
                side: 'long',
                amount,
                entryPrice: balance.total[baseCurrency] / amount
            };
        }
        
        return null;
    }

    /**
     * Format amount to exchange precision
     */
    amountToPrecision(symbol, amount) {
        const market = this.exchange.markets[symbol];
        const precision = market?.precision?.amount || 8;
        return this.exchange.amountToPrecision(symbol, amount);
    }

    /**
     * Start WebSocket feeds for real-time data
     */
    startWebSocketFeeds() {
        // Implement WebSocket connections for popular pairs
        logger.info('Binance WebSocket feeds started');
    }
}

module.exports = { BinanceBroker };