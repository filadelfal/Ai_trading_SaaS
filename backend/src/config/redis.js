/**
 * Redis Configuration for Caching and Real-time Data
 */
const Redis = require('ioredis');
const { logger } = require('../utils/logger');

class RedisManager {
    constructor() {
        this.client = null;
        this.subscriber = null;
        this.isReady = false;
    }

    async connect() {
        const config = {
            host: process.env.REDIS_HOST || 'localhost',
            port: parseInt(process.env.REDIS_PORT) || 6379,
            password: process.env.REDIS_PASSWORD,
            retryStrategy: (times) => {
                const delay = Math.min(times * 50, 2000);
                return delay;
            },
            maxRetriesPerRequest: 3,
            enableReadyCheck: true,
            lazyConnect: true
        };

        this.client = new Redis(config);
        this.subscriber = new Redis(config);

        // Client events
        this.client.on('connect', () => {
            logger.info('Redis client connecting...');
        });

        this.client.on('ready', () => {
            this.isReady = true;
            logger.info('Redis client ready');
        });

        this.client.on('error', (err) => {
            logger.error('Redis client error:', err);
            this.isReady = false;
        });

        this.client.on('close', () => {
            logger.warn('Redis client closed');
            this.isReady = false;
        });

        // Subscriber events
        this.subscriber.on('ready', () => {
            logger.info('Redis subscriber ready');
        });

        this.subscriber.on('error', (err) => {
            logger.error('Redis subscriber error:', err);
        });

        // Connect
        await this.client.connect();
        await this.subscriber.connect();

        return this.client;
    }

    async disconnect() {
        if (this.client) {
            await this.client.quit();
        }
        if (this.subscriber) {
            await this.subscriber.quit();
        }
        this.isReady = false;
        logger.info('Redis connections closed');
    }

    // Cache operations
    async set(key, value, ttlSeconds = 3600) {
        if (!this.isReady) return null;
        
        try {
            const serialized = JSON.stringify(value);
            if (ttlSeconds > 0) {
                await this.client.setex(key, ttlSeconds, serialized);
            } else {
                await this.client.set(key, serialized);
            }
            return true;
        } catch (error) {
            logger.error('Redis set error:', error);
            return false;
        }
    }

    async get(key) {
        if (!this.isReady) return null;
        
        try {
            const value = await this.client.get(key);
            return value ? JSON.parse(value) : null;
        } catch (error) {
            logger.error('Redis get error:', error);
            return null;
        }
    }

    async del(key) {
        if (!this.isReady) return false;
        
        try {
            await this.client.del(key);
            return true;
        } catch (error) {
            logger.error('Redis delete error:', error);
            return false;
        }
    }

    async exists(key) {
        if (!this.isReady) return false;
        
        try {
            const result = await this.client.exists(key);
            return result === 1;
        } catch (error) {
            logger.error('Redis exists error:', error);
            return false;
        }
    }

    // Hash operations
    async hset(key, field, value) {
        if (!this.isReady) return null;
        
        try {
            const serialized = JSON.stringify(value);
            return await this.client.hset(key, field, serialized);
        } catch (error) {
            logger.error('Redis hset error:', error);
            return null;
        }
    }

    async hget(key, field) {
        if (!this.isReady) return null;
        
        try {
            const value = await this.client.hget(key, field);
            return value ? JSON.parse(value) : null;
        } catch (error) {
            logger.error('Redis hget error:', error);
            return null;
        }
    }

    async hgetall(key) {
        if (!this.isReady) return {};
        
        try {
            const result = await this.client.hgetall(key);
            const parsed = {};
            for (const [field, value] of Object.entries(result)) {
                parsed[field] = JSON.parse(value);
            }
            return parsed;
        } catch (error) {
            logger.error('Redis hgetall error:', error);
            return {};
        }
    }

    // Pub/Sub operations
    async publish(channel, message) {
        if (!this.isReady) return false;
        
        try {
            const serialized = JSON.stringify(message);
            await this.client.publish(channel, serialized);
            return true;
        } catch (error) {
            logger.error('Redis publish error:', error);
            return false;
        }
    }

    async subscribe(channel, callback) {
        if (!this.isReady) return false;
        
        try {
            await this.subscriber.subscribe(channel);
            this.subscriber.on('message', (ch, message) => {
                if (ch === channel) {
                    try {
                        const parsed = JSON.parse(message);
                        callback(parsed);
                    } catch (error) {
                        logger.error('Redis message parse error:', error);
                    }
                }
            });
            return true;
        } catch (error) {
            logger.error('Redis subscribe error:', error);
            return false;
        }
    }

    // Rate limiting
    async rateLimit(key, limit, windowSeconds) {
        if (!this.isReady) return { allowed: true, remaining: limit };
        
        const now = Math.floor(Date.now() / 1000);
        const windowKey = `${key}:${Math.floor(now / windowSeconds)}`;
        
        try {
            const current = await this.client.incr(windowKey);
            if (current === 1) {
                await this.client.expire(windowKey, windowSeconds);
            }
            
            const remaining = Math.max(0, limit - current);
            return {
                allowed: current <= limit,
                remaining,
                total: limit,
                reset: (Math.floor(now / windowSeconds) + 1) * windowSeconds
            };
        } catch (error) {
            logger.error('Redis rate limit error:', error);
            return { allowed: true, remaining: limit };
        }
    }

    // Distributed locks
    async acquireLock(key, ttlSeconds = 10) {
        if (!this.isReady) return null;
        
        const lockKey = `lock:${key}`;
        const lockValue = Date.now().toString();
        
        try {
            const acquired = await this.client.set(lockKey, lockValue, 'EX', ttlSeconds, 'NX');
            return acquired ? lockValue : null;
        } catch (error) {
            logger.error('Redis acquire lock error:', error);
            return null;
        }
    }

    async releaseLock(key, lockValue) {
        if (!this.isReady) return false;
        
        const lockKey = `lock:${key}`;
        
        try {
            const currentValue = await this.client.get(lockKey);
            if (currentValue === lockValue) {
                await this.client.del(lockKey);
                return true;
            }
            return false;
        } catch (error) {
            logger.error('Redis release lock error:', error);
            return false;
        }
    }
}

// Create singleton instance
const redisManager = new RedisManager();

module.exports = { redisManager };