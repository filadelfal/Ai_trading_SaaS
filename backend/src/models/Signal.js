/**
 * Signal Model - AI Trading Signals Storage
 */
const mongoose = require('mongoose');

const signalSchema = new mongoose.Schema({
    symbol: {
        type: String,
        required: true,
        uppercase: true,
        index: true
    },
    timeframe: {
        type: String,
        default: '1h',
        index: true
    },
    signal: {
        type: String,
        enum: ['BUY', 'SELL', 'HOLD'],
        required: true
    },
    confidence: {
        type: Number,
        min: 0,
        max: 1,
        required: true
    },
    entryPrice: {
        type: Number
    },
    stopLoss: {
        type: Number
    },
    takeProfit: {
        type: Number
    },
    volatility: {
        type: Number
    },
    riskReward: {
        type: Number
    },
    positionSize: {
        type: Number
    },
    marketContext: {
        trend: String,
        volatilityRegime: String,
        liquidity: String,
        volumeProfile: mongoose.Schema.Types.Mixed
    },
    smcAnalysis: {
        orderBlocks: mongoose.Schema.Types.Mixed,
        liquidityZones: mongoose.Schema.Types.Mixed,
        bosChoch: mongoose.Schema.Types.Mixed,
        fvg: mongoose.Schema.Types.Mixed
    },
    modelContributions: {
        deepLearning: { type: Number, min: 0, max: 1 },
        reinforcementLearning: { type: Number, min: 0, max: 1 },
        smcAnalyzer: { type: Number, min: 0, max: 1 }
    },
    isExecuted: {
        type: Boolean,
        default: false
    },
    executedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    executedAt: {
        type: Date
    },
    accuracy: {
        type: Number,
        min: -1,
        max: 1
    },
    validatedAt: {
        type: Date
    },
    expiresAt: {
        type: Date,
        default: () => new Date(Date.now() + 3600000) // 1 hour expiry
    },
    metadata: {
        type: Map,
        of: mongoose.Schema.Types.Mixed
    }
}, {
    timestamps: true
});

// Indexes
signalSchema.index({ symbol: 1, timeframe: 1, createdAt: -1 });
signalSchema.index({ signal: 1, confidence: -1 });
signalSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// Virtual for isExpired
signalSchema.virtual('isExpired').get(function() {
    return this.expiresAt && this.expiresAt < new Date();
});

// Static method to get latest signal
signalSchema.statics.getLatest = function(symbol, timeframe = '1h') {
    return this.findOne({ symbol, timeframe })
        .sort({ createdAt: -1 });
};

// Static method to get signal accuracy
signalSchema.statics.getAccuracyStats = async function(symbol) {
    const stats = await this.aggregate([
        {
            $match: {
                symbol,
                isExecuted: true,
                accuracy: { $exists: true }
            }
        },
        {
            $group: {
                _id: '$signal',
                count: { $sum: 1 },
                avgAccuracy: { $avg: '$accuracy' },
                totalAccuracy: { $sum: '$accuracy' }
            }
        }
    ]);
    
    return stats;
};

// Update signal accuracy after trade
signalSchema.methods.updateAccuracy = async function(tradeResult) {
    const wasCorrect = (this.signal === 'BUY' && tradeResult.pnl > 0) ||
                       (this.signal === 'SELL' && tradeResult.pnl > 0) ||
                       (this.signal === 'HOLD' && Math.abs(tradeResult.pnl) < tradeResult.quantity * 0.01);
    
    this.accuracy = wasCorrect ? 1 : -1;
    this.validatedAt = new Date();
    await this.save();
    
    return { wasCorrect, accuracy: this.accuracy };
};

const Signal = mongoose.model('Signal', signalSchema);

module.exports = Signal;