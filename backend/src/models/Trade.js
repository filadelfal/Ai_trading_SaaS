/**
 * Trade Model - Record all trades
 */
const mongoose = require('mongoose');

const tradeSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    orderId: {
        type: String,
        required: true,
        unique: true
    },
    symbol: {
        type: String,
        required: true,
        uppercase: true,
        index: true
    },
    action: {
        type: String,
        enum: ['BUY', 'SELL'],
        required: true
    },
    type: {
        type: String,
        enum: ['MARKET', 'LIMIT', 'STOP', 'STOP_LIMIT'],
        default: 'MARKET'
    },
    status: {
        type: String,
        enum: ['PENDING', 'OPEN', 'CLOSED', 'CANCELLED', 'REJECTED'],
        default: 'PENDING',
        index: true
    },
    entryPrice: {
        type: Number,
        required: true
    },
    exitPrice: {
        type: Number
    },
    quantity: {
        type: Number,
        required: true
    },
    stopLoss: {
        type: Number
    },
    takeProfit: {
        type: Number
    },
    pnl: {
        type: Number,
        default: 0
    },
    pnlPercent: {
        type: Number,
        default: 0
    },
    fees: {
        type: Number,
        default: 0
    },
    commission: {
        type: Number,
        default: 0
    },
    swap: {
        type: Number,
        default: 0
    },
    leverage: {
        type: Number,
        default: 1
    },
    margin: {
        type: Number
    },
    aiSignal: {
        signal: {
            type: String,
            enum: ['BUY', 'SELL', 'HOLD']
        },
        confidence: {
            type: Number,
            min: 0,
            max: 1
        },
        prediction: mongoose.Schema.Types.Mixed
    },
    riskMetrics: {
        positionSize: Number,
        riskAmount: Number,
        riskPercent: Number,
        kellyFraction: Number,
        var: Number
    },
    executionDetails: {
        broker: String,
        latency: Number,
        slippage: Number,
        fillPrice: Number
    },
    notes: {
        type: String
    },
    tags: [{
        type: String
    }],
    openedAt: {
        type: Date,
        default: Date.now,
        index: true
    },
    closedAt: {
        type: Date
    },
    metadata: {
        type: Map,
        of: mongoose.Schema.Types.Mixed
    }
}, {
    timestamps: true,
    toJSON: { virtuals: true }
});

// Compound indexes for efficient queries
tradeSchema.index({ userId: 1, status: 1 });
tradeSchema.index({ userId: 1, openedAt: -1 });
tradeSchema.index({ symbol: 1, openedAt: -1 });
tradeSchema.index({ status: 1, openedAt: 1 });

// Virtual for duration
tradeSchema.virtual('duration').get(function() {
    if (!this.closedAt) return null;
    return this.closedAt - this.openedAt;
});

// Calculate PnL when closing trade
tradeSchema.pre('save', function(next) {
    if (this.isModified('status') && this.status === 'CLOSED' && this.exitPrice) {
        const multiplier = this.action === 'BUY' ? 1 : -1;
        this.pnl = multiplier * (this.exitPrice - this.entryPrice) * this.quantity;
        this.pnlPercent = (this.pnl / (this.entryPrice * this.quantity)) * 100;
        this.closedAt = new Date();
    }
    next();
});

// Static method to get user stats
tradeSchema.statics.getUserStats = async function(userId, days = 30) {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    
    const stats = await this.aggregate([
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
                minPnl: { $min: '$pnl' }
            }
        }
    ]);
    
    if (stats.length === 0) {
        return {
            totalTrades: 0,
            totalPnL: 0,
            winningTrades: 0,
            losingTrades: 0,
            winRate: 0,
            totalFees: 0,
            avgPnl: 0,
            maxPnl: 0,
            minPnl: 0
        };
    }
    
    const result = stats[0];
    result.winRate = (result.winningTrades / result.totalTrades) * 100;
    
    return result;
};

// Static method to get symbol performance
tradeSchema.statics.getSymbolPerformance = async function(symbol) {
    const performance = await this.aggregate([
        {
            $match: {
                symbol: symbol.toUpperCase(),
                status: 'CLOSED'
            }
        },
        {
            $group: {
                _id: '$symbol',
                totalTrades: { $sum: 1 },
                totalPnL: { $sum: '$pnl' },
                avgPnl: { $avg: '$pnl' },
                winRate: {
                    $avg: {
                        $cond: [{ $gt: ['$pnl', 0] }, 100, 0]
                    }
                }
            }
        }
    ]);
    
    return performance[0] || null;
};

const Trade = mongoose.model('Trade', tradeSchema);

module.exports = Trade;