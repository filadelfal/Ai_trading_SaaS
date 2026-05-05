/**
 * Queue Manager - Bull + RabbitMQ
 * Handles background jobs, trade execution, notifications, and scheduled tasks
 */
const Queue = require('bull');
const { createBullBoard } = require('@bull-board/api');
const { BullAdapter } = require('@bull-board/api/bullAdapter');
const { ExpressAdapter } = require('@bull-board/express');
const amqp = require('amqplib');
const { logger } = require('../../utils/logger');
const { redisManager } = require('../../config/redis');

class QueueManager {
    constructor() {
        this.queues = new Map();
        this.rabbitConnection = null;
        this.rabbitChannel = null;
        this.isInitialized = false;
    }

    /**
     * Initialize all queues
     * @param {Object} redisClient - Redis client
     */
    async initialize(redisClient) {
        try {
            this.redisClient = redisClient;
            
            // Initialize Bull queues
            await this.initBullQueues();
            
            // Initialize RabbitMQ
            await this.initRabbitMQ();
            
            this.isInitialized = true;
            logger.info('Queue manager initialized');
        } catch (error) {
            logger.error('Queue manager initialization error:', error);
            throw error;
        }
    }

    /**
     * Initialize Bull queues
     */
    async initBullQueues() {
        const queueConfig = {
            redis: {
                host: process.env.REDIS_HOST || 'localhost',
                port: parseInt(process.env.REDIS_PORT) || 6379,
                password: process.env.REDIS_PASSWORD
            },
            defaultJobOptions: {
                attempts: 3,
                backoff: {
                    type: 'exponential',
                    delay: 1000
                },
                removeOnComplete: 100,
                removeOnFail: 500
            }
        };

        // Trade execution queue
        const tradeQueue = new Queue('trade-execution', queueConfig);
        this.setupTradeQueue(tradeQueue);
        this.queues.set('trade-execution', tradeQueue);

        // Signal processing queue
        const signalQueue = new Queue('signal-processing', queueConfig);
        this.setupSignalQueue(signalQueue);
        this.queues.set('signal-processing', signalQueue);

        // Notification queue
        const notificationQueue = new Queue('notifications', queueConfig);
        this.setupNotificationQueue(notificationQueue);
        this.queues.set('notifications', notificationQueue);

        // Email queue
        const emailQueue = new Queue('emails', queueConfig);
        this.setupEmailQueue(emailQueue);
        this.queues.set('emails', emailQueue);

        // Backtest queue
        const backtestQueue = new Queue('backtests', queueConfig);
        this.setupBacktestQueue(backtestQueue);
        this.queues.set('backtests', backtestQueue);

        // Report generation queue
        const reportQueue = new Queue('reports', queueConfig);
        this.setupReportQueue(reportQueue);
        this.queues.set('reports', reportQueue);

        // Cleanup queue
        const cleanupQueue = new Queue('cleanup', queueConfig);
        this.setupCleanupQueue(cleanupQueue);
        this.queues.set('cleanup', cleanupQueue);

        // Setup Bull Board for monitoring
        if (process.env.NODE_ENV === 'production') {
            const serverAdapter = new ExpressAdapter();
            serverAdapter.setBasePath('/admin/queues');
            
            const bullAdapters = Array.from(this.queues.values()).map(
                queue => new BullAdapter(queue)
            );
            
            createBullBoard({
                queues: bullAdapters,
                serverAdapter
            });
        }

        logger.info(`Initialized ${this.queues.size} Bull queues`);
    }

    /**
     * Initialize RabbitMQ for message routing
     */
    async initRabbitMQ() {
        try {
            const rabbitUrl = process.env.RABBITMQ_URL || 'amqp://localhost:5672';
            this.rabbitConnection = await amqp.connect(rabbitUrl);
            this.rabbitChannel = await this.rabbitConnection.createChannel();
            
            // Declare exchanges
            await this.rabbitChannel.assertExchange('trading.events', 'topic', { durable: true });
            await this.rabbitChannel.assertExchange('notifications', 'fanout', { durable: true });
            await this.rabbitChannel.assertExchange('market.data', 'topic', { durable: true });
            
            // Declare queues
            await this.rabbitChannel.assertQueue('trade.events', { durable: true });
            await this.rabbitChannel.assertQueue('price.updates', { durable: true });
            await this.rabbitChannel.assertQueue('signal.generated', { durable: true });
            await this.rabbitChannel.assertQueue('user.actions', { durable: true });
            
            // Bind queues to exchanges
            await this.rabbitChannel.bindQueue('trade.events', 'trading.events', 'trade.*');
            await this.rabbitChannel.bindQueue('price.updates', 'market.data', 'price.*');
            await this.rabbitChannel.bindQueue('signal.generated', 'market.data', 'signal.*');
            
            logger.info('RabbitMQ initialized');
        } catch (error) {
            logger.error('RabbitMQ initialization error:', error);
            throw error;
        }
    }

    /**
     * Setup trade execution queue processor
     */
    setupTradeQueue(queue) {
        queue.process('execute', 5, async (job) => {
            const { tradeData } = job.data;
            
            try {
                logger.info(`Processing trade execution: ${job.id}`);
                
                // Execute trade logic
                const result = await this.processTradeExecution(tradeData);
                
                // Publish to RabbitMQ
                await this.publishToRabbitMQ('trading.events', 'trade.executed', {
                    tradeId: job.id,
                    result,
                    timestamp: Date.now()
                });
                
                return result;
            } catch (error) {
                logger.error(`Trade execution failed for job ${job.id}:`, error);
                throw error;
            }
        });

        queue.process('modify', 5, async (job) => {
            const { orderId, modifications } = job.data;
            return await this.processTradeModification(orderId, modifications);
        });

        queue.process('close', 5, async (job) => {
            const { orderId } = job.data;
            return await this.processTradeClose(orderId);
        });
    }

    /**
     * Setup signal processing queue
     */
    setupSignalQueue(queue) {
        queue.process('generate', 10, async (job) => {
            const { symbol, timeframe } = job.data;
            
            try {
                const signal = await this.generateSignal(symbol, timeframe);
                
                // Broadcast via WebSocket
                await this.publishToRabbitMQ('market.data', 'signal.generated', {
                    symbol,
                    signal,
                    timestamp: Date.now()
                });
                
                return signal;
            } catch (error) {
                logger.error(`Signal generation failed for ${symbol}:`, error);
                throw error;
            }
        });

        queue.process('aggregate', 5, async (job) => {
            const { symbols } = job.data;
            return await this.aggregateSignals(symbols);
        });
    }

    /**
     * Setup notification queue
     */
    setupNotificationQueue(queue) {
        queue.process('send', 20, async (job) => {
            const { userId, type, data } = job.data;
            
            try {
                switch (type) {
                    case 'telegram':
                        await this.sendTelegramNotification(userId, data);
                        break;
                    case 'email':
                        await this.sendEmailNotification(userId, data);
                        break;
                    case 'push':
                        await this.sendPushNotification(userId, data);
                        break;
                    case 'whatsapp':
                        await this.sendWhatsAppNotification(userId, data);
                        break;
                    default:
                        logger.warn(`Unknown notification type: ${type}`);
                }
                
                logger.info(`Notification sent to user ${userId}: ${type}`);
                return { success: true };
            } catch (error) {
                logger.error(`Notification failed for user ${userId}:`, error);
                throw error;
            }
        });
    }

    /**
     * Setup email queue
     */
    setupEmailQueue(queue) {
        queue.process('send', 10, async (job) => {
            const { to, subject, template, data } = job.data;
            
            try {
                const result = await this.sendEmail(to, subject, template, data);
                logger.info(`Email sent to ${to}: ${subject}`);
                return result;
            } catch (error) {
                logger.error(`Email failed to ${to}:`, error);
                throw error;
            }
        });
    }

    /**
     * Setup backtest queue
     */
    setupBacktestQueue(queue) {
        queue.process('run', 1, async (job) => {
            const { backtestId, params } = job.data;
            
            try {
                logger.info(`Running backtest: ${backtestId}`);
                
                const results = await this.runBacktest(params);
                
                // Update backtest status
                await this.updateBacktestStatus(backtestId, 'completed', results);
                
                // Notify user
                await this.addToQueue('notifications', 'send', {
                    userId: params.userId,
                    type: 'email',
                    data: {
                        subject: 'Backtest Complete',
                        template: 'backtest_completed',
                        context: { backtestId, results }
                    }
                });
                
                return results;
            } catch (error) {
                logger.error(`Backtest failed ${backtestId}:`, error);
                await this.updateBacktestStatus(backtestId, 'failed', { error: error.message });
                throw error;
            }
        });
    }

    /**
     * Setup report generation queue
     */
    setupReportQueue(queue) {
        queue.process('generate', 3, async (job) => {
            const { reportId, type, params } = job.data;
            
            try {
                const report = await this.generateReport(type, params);
                
                // Store report
                await this.storeReport(reportId, report);
                
                return report;
            } catch (error) {
                logger.error(`Report generation failed ${reportId}:`, error);
                throw error;
            }
        });
    }

    /**
     * Setup cleanup queue
     */
    setupCleanupQueue(queue) {
        queue.process('clean-logs', 1, async (job) => {
            const { daysOld = 30 } = job.data;
            return await this.cleanOldLogs(daysOld);
        });

        queue.process('clean-temp', 1, async (job) => {
            return await this.cleanTempFiles();
        });

        queue.process('archive-trades', 1, async (job) => {
            const { olderThanDays = 90 } = job.data;
            return await this.archiveOldTrades(olderThanDays);
        });
    }

    /**
     * Add job to queue
     * @param {string} queueName - Queue name
     * @param {string} jobName - Job name
     * @param {Object} data - Job data
     * @param {Object} options - Job options
     */
    async addToQueue(queueName, jobName, data, options = {}) {
        const queue = this.queues.get(queueName);
        
        if (!queue) {
            throw new Error(`Queue ${queueName} not found`);
        }
        
        const job = await queue.add(jobName, data, {
            attempts: options.attempts || 3,
            backoff: options.backoff || { type: 'exponential', delay: 1000 },
            delay: options.delay || 0,
            removeOnComplete: options.removeOnComplete || true,
            ...options
        });
        
        logger.debug(`Job ${job.id} added to queue ${queueName}`);
        return job;
    }

    /**
     * Add multiple jobs to queue
     * @param {string} queueName - Queue name
     * @param {Array} jobs - Array of jobs
     */
    async addBulkToQueue(queueName, jobs) {
        const queue = this.queues.get(queueName);
        
        if (!queue) {
            throw new Error(`Queue ${queueName} not found`);
        }
        
        const added = await queue.addBulk(jobs);
        logger.debug(`Added ${added.length} jobs to ${queueName}`);
        return added;
    }

    /**
     * Get queue metrics
     * @param {string} queueName - Queue name
     */
    async getQueueMetrics(queueName) {
        const queue = this.queues.get(queueName);
        
        if (!queue) {
            throw new Error(`Queue ${queueName} not found`);
        }
        
        const [waiting, active, completed, failed, delayed] = await Promise.all([
            queue.getWaitingCount(),
            queue.getActiveCount(),
            queue.getCompletedCount(),
            queue.getFailedCount(),
            queue.getDelayedCount()
        ]);
        
        return {
            waiting,
            active,
            completed,
            failed,
            delayed,
            total: waiting + active + completed + failed + delayed
        };
    }

    /**
     * Publish message to RabbitMQ
     * @param {string} exchange - Exchange name
     * @param {string} routingKey - Routing key
     * @param {Object} message - Message content
     */
    async publishToRabbitMQ(exchange, routingKey, message) {
        if (!this.rabbitChannel) {
            throw new Error('RabbitMQ not initialized');
        }
        
        this.rabbitChannel.publish(
            exchange,
            routingKey,
            Buffer.from(JSON.stringify(message)),
            { persistent: true }
        );
        
        logger.debug(`Message published to ${exchange}:${routingKey}`);
    }

    /**
     * Consume messages from RabbitMQ
     * @param {string} queueName - Queue name
     * @param {Function} callback - Message handler
     */
    async consumeFromRabbitMQ(queueName, callback) {
        if (!this.rabbitChannel) {
            throw new Error('RabbitMQ not initialized');
        }
        
        await this.rabbitChannel.consume(queueName, async (msg) => {
            if (msg) {
                try {
                    const content = JSON.parse(msg.content.toString());
                    await callback(content);
                    this.rabbitChannel.ack(msg);
                } catch (error) {
                    logger.error(`Error processing message from ${queueName}:`, error);
                    this.rabbitChannel.nack(msg, false, false); // Dead letter
                }
            }
        });
        
        logger.info(`Consuming from queue: ${queueName}`);
    }

    /**
     * Schedule recurring job
     * @param {string} queueName - Queue name
     * @param {string} jobName - Job name
     * @param {string} cronPattern - Cron pattern
     * @param {Object} data - Job data
     */
    async scheduleRecurringJob(queueName, jobName, cronPattern, data) {
        const queue = this.queues.get(queueName);
        
        if (!queue) {
            throw new Error(`Queue ${queueName} not found`);
        }
        
        const job = await queue.add(jobName, data, {
            repeat: { cron: cronPattern },
            removeOnComplete: false
        });
        
        logger.info(`Scheduled recurring job ${job.id} with cron ${cronPattern}`);
        return job;
    }

    /**
     * Remove all jobs from queue
     * @param {string} queueName - Queue name
     */
    async emptyQueue(queueName) {
        const queue = this.queues.get(queueName);
        
        if (!queue) {
            throw new Error(`Queue ${queueName} not found`);
        }
        
        await queue.empty();
        logger.info(`Queue ${queueName} emptied`);
    }

    /**
     * Get job by ID
     * @param {string} queueName - Queue name
     * @param {string} jobId - Job ID
     */
    async getJob(queueName, jobId) {
        const queue = this.queues.get(queueName);
        
        if (!queue) {
            throw new Error(`Queue ${queueName} not found`);
        }
        
        return await queue.getJob(jobId);
    }

    /**
     * Retry failed job
     * @param {string} queueName - Queue name
     * @param {string} jobId - Job ID
     */
    async retryJob(queueName, jobId) {
        const queue = this.queues.get(queueName);
        
        if (!queue) {
            throw new Error(`Queue ${queueName} not found`);
        }
        
        const job = await queue.getJob(jobId);
        
        if (job) {
            await job.retry();
            logger.info(`Job ${jobId} retried`);
            return true;
        }
        
        return false;
    }

    // Job processing handlers (implement based on your business logic)
    async processTradeExecution(tradeData) {
        // Implement trade execution logic
        return { executed: true, orderId: `ORD_${Date.now()}` };
    }

    async processTradeModification(orderId, modifications) {
        // Implement trade modification logic
        return { modified: true, orderId, modifications };
    }

    async processTradeClose(orderId) {
        // Implement trade close logic
        return { closed: true, orderId };
    }

    async generateSignal(symbol, timeframe) {
        // Implement signal generation logic
        return { signal: 'BUY', confidence: 0.75 };
    }

    async aggregateSignals(symbols) {
        // Implement signal aggregation logic
        return { aggregated: true };
    }

    async sendTelegramNotification(userId, data) {
        // Implement Telegram notification
        logger.info(`Telegram notification to ${userId}: ${data.message}`);
    }

    async sendEmailNotification(userId, data) {
        // Implement email notification
        logger.info(`Email notification to ${userId}: ${data.subject}`);
    }

    async sendPushNotification(userId, data) {
        // Implement push notification
        logger.info(`Push notification to ${userId}`);
    }

    async sendWhatsAppNotification(userId, data) {
        // Implement WhatsApp notification
        logger.info(`WhatsApp notification to ${userId}`);
    }

    async sendEmail(to, subject, template, data) {
        // Implement email sending
        logger.info(`Email sent to ${to}: ${subject}`);
        return { sent: true };
    }

    async runBacktest(params) {
        // Implement backtest logic
        return { sharpeRatio: 2.5, totalReturn: 0.15 };
    }

    async updateBacktestStatus(backtestId, status, data) {
        // Implement status update
        logger.info(`Backtest ${backtestId} status: ${status}`);
    }

    async generateReport(type, params) {
        // Implement report generation
        return { type, generatedAt: new Date() };
    }

    async storeReport(reportId, report) {
        // Implement report storage
        logger.info(`Report ${reportId} stored`);
    }

    async cleanOldLogs(daysOld) {
        // Implement log cleanup
        logger.info(`Cleaned logs older than ${daysOld} days`);
        return { cleaned: true };
    }

    async cleanTempFiles() {
        // Implement temp file cleanup
        logger.info('Temporary files cleaned');
        return { cleaned: true };
    }

    async archiveOldTrades(olderThanDays) {
        // Implement trade archiving
        logger.info(`Archived trades older than ${olderThanDays} days`);
        return { archived: true };
    }

    /**
     * Graceful shutdown
     */
    async shutdown() {
        logger.info('Shutting down queue manager...');
        
        // Close Bull queues
        for (const [name, queue] of this.queues) {
            await queue.close();
            logger.info(`Closed queue: ${name}`);
        }
        
        // Close RabbitMQ
        if (this.rabbitChannel) {
            await this.rabbitChannel.close();
        }
        if (this.rabbitConnection) {
            await this.rabbitConnection.close();
        }
        
        logger.info('Queue manager shutdown complete');
    }
}

// Singleton instance
const queueManager = new QueueManager();

/**
 * Initialize queues
 */
const initializeQueues = async (redisClient) => {
    await queueManager.initialize(redisClient);
    return queueManager;
};

module.exports = {
    queueManager,
    initializeQueues
};