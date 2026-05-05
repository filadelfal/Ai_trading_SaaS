/**
 * Execution Engine - Multi-broker Order Routing
 * Handles order execution across multiple brokers with failover
 */
const { BinanceBroker } = require('./binance');
const { MT5Broker } = require('./mt5');
const { redisManager } = require('../../config/redis');
const { logger } = require('../../utils/logger');
const crypto = require('crypto');

class ExecutionEngine {
    constructor() {
        this.brokers = {
            binance: new BinanceBroker(),
            mt5: new MT5Broker()
        };
        this.activeBroker = null;
        this.orderCache = new Map();
        this.initialize();
    }

    async initialize() {
        // Determine best broker based on symbol
        this.activeBroker = this.brokers.binance; // Default
        
        // Initialize all brokers
        for (const [name, broker] of Object.entries(this.brokers)) {
            try {
                await broker.initialize();
                logger.info(`Broker ${name} initialized`);
            } catch (error) {
                logger.error(`Failed to initialize broker ${name}:`, error);
            }
        }
    }

    /**
     * Execute a market order
     * @param {Object} order - Order details
     * @returns {Promise<Object>} Execution result
     */
    async executeOrder(order) {
        const startTime = Date.now();
        const orderId = this.generateOrderId();

        try {
            // Select broker based on symbol
            const broker = this.selectBroker(order.symbol);
            
            // Pre-flight checks
            await this.preFlightChecks(order, broker);
            
            // Execute order
            const result = await broker.executeOrder({
                ...order,
                orderId
            });

            const latency = Date.now() - startTime;

            // Cache order result
            this.orderCache.set(orderId, {
                ...result,
                timestamp: Date.now(),
                broker: broker.name
            });

            // Clean up old orders (keep last 1000)
            if (this.orderCache.size > 1000) {
                const oldest = Array.from(this.orderCache.keys())[0];
                this.orderCache.delete(oldest);
            }

            logger.info(`Order executed: ${orderId}`, {
                symbol: order.symbol,
                action: order.action,
                price: result.executedPrice,
                latency
            });

            return {
                success: true,
                orderId,
                executedPrice: result.executedPrice,
                quantity: result.quantity,
                broker: broker.name,
                latency,
                slippage: result.slippage || 0,
                timestamp: Date.now()
            };

        } catch (error) {
            logger.error(`Order execution failed: ${orderId}`, error);
            
            // Try failover broker if available
            if (this.shouldFailover(error)) {
                logger.info(`Attempting failover for order ${orderId}`);
                return await this.failoverExecution(order);
            }

            return {
                success: false,
                orderId,
                error: error.message,
                timestamp: Date.now()
            };
        }
    }

    /**
     * Close an existing order
     * @param {Object} closeRequest - Close order details
     * @returns {Promise<Object>} Close result
     */
    async closeOrder(closeRequest) {
        const startTime = Date.now();
        
        try {
            const cachedOrder = this.orderCache.get(closeRequest.orderId);
            const broker = this.selectBroker(closeRequest.symbol);
            
            const result = await broker.closeOrder({
                orderId: closeRequest.orderId,
                symbol: closeRequest.symbol,
                quantity: closeRequest.quantity,
                price: closeRequest.price
            });

            const latency = Date.now() - startTime;

            return {
                success: true,
                executedPrice: result.price,
                latency,
                slippage: result.slippage || 0
            };

        } catch (error) {
            logger.error(`Close order failed: ${closeRequest.orderId}`, error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Modify existing order (SL/TP)
     * @param {string} orderId - Order ID
     * @param {Object} modifications - SL/TP modifications
     * @returns {Promise<Object>} Modification result
     */
    async modifyOrder(orderId, modifications) {
        try {
            const cachedOrder = this.orderCache.get(orderId);
            if (!cachedOrder) {
                throw new Error('Order not found');
            }

            const broker = this.selectBroker(cachedOrder.symbol);
            const result = await broker.modifyOrder(orderId, modifications);

            // Update cache
            this.orderCache.set(orderId, {
                ...cachedOrder,
                ...modifications,
                modifiedAt: Date.now()
            });

            return {
                success: true,
                orderId,
                modifications: result
            };

        } catch (error) {
            logger.error(`Modify order failed: ${orderId}`, error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Get current market price
     * @param {string} symbol - Trading symbol
     * @returns {Promise<number>} Current price
     */
    async getMarketPrice(symbol) {
        const cacheKey = `price:${symbol}`;
        
        // Check cache first (100ms TTL for real-time prices)
        const cached = await redisManager.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < 100) {
            return cached.price;
        }

        try {
            const broker = this.selectBroker(symbol);
            const price = await broker.getPrice(symbol);
            
            await redisManager.set(cacheKey, {
                price,
                timestamp: Date.now()
            }, 1); // 1 second TTL

            return price;

        } catch (error) {
            logger.error(`Get price failed for ${symbol}:`, error);
            throw error;
        }
    }

    /**
     * Get open positions for user
     * @param {string} userId - User ID
     * @returns {Promise<Array>} Open positions
     */
    async getOpenPositions(userId) {
        try {
            const positions = [];
            
            for (const [name, broker] of Object.entries(this.brokers)) {
                const brokerPositions = await broker.getPositions(userId);
                positions.push(...brokerPositions);
            }
            
            return positions;
        } catch (error) {
            logger.error('Get positions error:', error);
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
            const balances = {};
            
            for (const [name, broker] of Object.entries(this.brokers)) {
                balances[name] = await broker.getBalance(userId);
            }
            
            return balances;
        } catch (error) {
            logger.error('Get balance error:', error);
            return null;
        }
    }

    /**
     * Select appropriate broker for symbol
     * @param {string} symbol - Trading symbol
     * @returns {Object} Broker instance
     */
    selectBroker(symbol) {
        symbol = symbol.toUpperCase();
        
        if (symbol.endsWith('USDT') || symbol.endsWith('BTC') || symbol.endsWith('ETH')) {
            return this.brokers.binance;
        } else if (['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'NZDUSD'].includes(symbol)) {
            return this.brokers.mt5;
        } else {
            return this.brokers.binance; // Default
        }
    }

    /**
     * Pre-flight checks before execution
     * @param {Object} order - Order details
     * @param {Object} broker - Broker instance
     */
    async preFlightChecks(order, broker) {
        // Check broker health
        const isHealthy = await broker.healthCheck();
        if (!isHealthy) {
            throw new Error('Broker is not healthy');
        }

        // Check minimum order size
        const minSize = broker.getMinOrderSize(order.symbol);
        if (order.quantity < minSize) {
            throw new Error(`Order size below minimum: ${minSize}`);
        }

        // Check maximum order size
        const maxSize = broker.getMaxOrderSize(order.symbol);
        if (order.quantity > maxSize) {
            throw new Error(`Order size exceeds maximum: ${maxSize}`);
        }

        // Check if market is open
        const isOpen = await broker.isMarketOpen(order.symbol);
        if (!isOpen) {
            throw new Error('Market is closed');
        }
    }

    /**
     * Determine if failover should be attempted
     * @param {Error} error - Execution error
     * @returns {boolean} Should failover
     */
    shouldFailover(error) {
        const failoverErrors = [
            'ECONNREFUSED',
            'ETIMEDOUT',
            'rate limit',
            'service unavailable',
            'connection refused'
        ];
        
        return failoverErrors.some(err => error.message.toLowerCase().includes(err));
    }

    /**
     * Execute order with failover broker
     * @param {Object} order - Original order
     * @returns {Promise<Object>} Execution result
     */
    async failoverExecution(order) {
        const failoverBroker = this.activeBroker.name === 'binance' 
            ? this.brokers.mt5 
            : this.brokers.binance;
        
        try {
            const result = await failoverBroker.executeOrder(order);
            
            logger.info(`Failover execution successful using ${failoverBroker.name}`);
            
            return {
                success: true,
                ...result,
                failover: true,
                originalBroker: this.activeBroker.name,
                failoverBroker: failoverBroker.name
            };
        } catch (failoverError) {
            logger.error('Failover execution also failed:', failoverError);
            throw new Error('All brokers unavailable');
        }
    }

    /**
     * Generate unique order ID
     * @returns {string} Order ID
     */
    generateOrderId() {
        const timestamp = Date.now().toString(36);
        const random = crypto.randomBytes(8).toString('hex');
        return `ORD_${timestamp}_${random}`;
    }

    /**
     * Get order status
     * @param {string} orderId - Order ID
     * @returns {Promise<Object>} Order status
     */
    async getOrderStatus(orderId) {
        const cached = this.orderCache.get(orderId);
        if (!cached) {
            return { status: 'unknown', orderId };
        }
        
        try {
            const broker = this.selectBroker(cached.symbol);
            const status = await broker.getOrderStatus(orderId);
            
            return {
                orderId,
                status: status.status,
                executedPrice: status.price,
                executedQuantity: status.quantity,
                remainingQuantity: status.remaining,
                timestamp: Date.now()
            };
        } catch (error) {
            logger.error(`Get order status failed: ${orderId}`, error);
            return { status: 'unknown', orderId, error: error.message };
        }
    }

    /**
     * Cancel pending order
     * @param {string} orderId - Order ID
     * @returns {Promise<Object>} Cancellation result
     */
    async cancelOrder(orderId) {
        const cached = this.orderCache.get(orderId);
        if (!cached) {
            return { success: false, error: 'Order not found' };
        }
        
        try {
            const broker = this.selectBroker(cached.symbol);
            await broker.cancelOrder(orderId);
            
            this.orderCache.delete(orderId);
            
            return {
                success: true,
                orderId,
                cancelledAt: Date.now()
            };
        } catch (error) {
            logger.error(`Cancel order failed: ${orderId}`, error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Get all open orders for user
     * @param {string} userId - User ID
     * @returns {Promise<Array>} Open orders
     */
    async getOpenOrders(userId) {
        try {
            const orders = [];
            
            for (const [name, broker] of Object.entries(this.brokers)) {
                const brokerOrders = await broker.getOpenOrders(userId);
                orders.push(...brokerOrders);
            }
            
            return orders;
        } catch (error) {
            logger.error('Get open orders error:', error);
            return [];
        }
    }
}

module.exports = { ExecutionEngine };