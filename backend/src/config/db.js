/**
 * MongoDB Connection Configuration
 * Enterprise-grade connection management
 */
const mongoose = require('mongoose');
const { logger } = require('../utils/logger');

class DatabaseConnection {
    constructor() {
        this.isConnected = false;
        this.connectionOptions = {
            useNewUrlParser: true,
            useUnifiedTopology: true,
            autoIndex: process.env.NODE_ENV !== 'production',
            maxPoolSize: 10,
            minPoolSize: 2,
            socketTimeoutMS: 45000,
            connectTimeoutMS: 10000,
            family: 4,
            retryWrites: true,
            retryReads: true,
            w: 'majority',
            readPreference: 'secondaryPreferred'
        };
    }

    async connect() {
        if (this.isConnected) {
            logger.info('Already connected to MongoDB');
            return;
        }

        const mongoURI = process.env.MONGODB_URI || 'mongodb://localhost:27017/trading_saas';

        try {
            await mongoose.connect(mongoURI, this.connectionOptions);
            this.isConnected = true;
            
            // Connection events
            mongoose.connection.on('connected', () => {
                logger.info('MongoDB connected successfully');
            });

            mongoose.connection.on('error', (err) => {
                logger.error('MongoDB connection error:', err);
                this.isConnected = false;
            });

            mongoose.connection.on('disconnected', () => {
                logger.warn('MongoDB disconnected');
                this.isConnected = false;
                this.attemptReconnect();
            });

            // Handle application termination
            process.on('SIGINT', async () => {
                await this.disconnect();
                process.exit(0);
            });

        } catch (error) {
            logger.error('Failed to connect to MongoDB:', error);
            throw error;
        }
    }

    async disconnect() {
        if (!this.isConnected) return;
        
        try {
            await mongoose.disconnect();
            this.isConnected = false;
            logger.info('MongoDB disconnected');
        } catch (error) {
            logger.error('Error disconnecting from MongoDB:', error);
            throw error;
        }
    }

    async attemptReconnect() {
        const maxRetries = 5;
        const retryDelay = 5000;

        for (let i = 0; i < maxRetries; i++) {
            logger.info(`Attempting to reconnect to MongoDB (${i + 1}/${maxRetries})...`);
            try {
                await this.connect();
                logger.info('Successfully reconnected to MongoDB');
                return;
            } catch (error) {
                logger.error(`Reconnection attempt ${i + 1} failed:`, error);
                if (i < maxRetries - 1) {
                    await new Promise(resolve => setTimeout(resolve, retryDelay));
                }
            }
        }
        logger.error('Failed to reconnect to MongoDB after maximum retries');
    }

    getStatus() {
        return {
            isConnected: this.isConnected,
            readyState: mongoose.connection.readyState,
            host: mongoose.connection.host,
            port: mongoose.connection.port,
            name: mongoose.connection.name
        };
    }
}

// Create singleton instance
const dbConnection = new DatabaseConnection();

// Helper function for connection
const connectDB = async () => {
    await dbConnection.connect();
};

// Helper function for disconnection
const disconnectDB = async () => {
    await dbConnection.disconnect();
};

module.exports = {
    connectDB,
    disconnectDB,
    dbConnection,
    mongoose
};