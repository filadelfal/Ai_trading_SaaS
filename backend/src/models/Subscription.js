/**
 * Subscription Model - User Plans & Billing
 */
const mongoose = require('mongoose');

const subscriptionSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    plan: {
        type: String,
        enum: ['free', 'pro', 'enterprise'],
        default: 'free'
    },
    status: {
        type: String,
        enum: ['active', 'inactive', 'cancelled', 'past_due', 'pending'],
        default: 'pending'
    },
    stripeSubscriptionId: {
        type: String,
        sparse: true
    },
    stripeCustomerId: {
        type: String,
        sparse: true
    },
    stripeSubscriptionItemId: {
        type: String,
        sparse: true
    },
    paystackSubscriptionCode: {
        type: String,
        sparse: true
    },
    paystackCustomerCode: {
        type: String,
        sparse: true
    },
    amount: {
        type: Number,
        required: true
    },
    currency: {
        type: String,
        default: 'usd'
    },
    features: {
        tradesPerMonth: { type: Number, default: 50 },
        maxPositionSize: { type: Number, default: 1000 },
        apiAccess: { type: Boolean, default: false },
        prioritySupport: { type: Boolean, default: false },
        advancedSignals: { type: Boolean, default: false },
        riskManagement: { type: Boolean, default: false },
        customIndicators: { type: Boolean, default: false }
    },
    startDate: {
        type: Date,
        default: Date.now
    },
    endDate: {
        type: Date
    },
    currentPeriodStart: {
        type: Date
    },
    currentPeriodEnd: {
        type: Date
    },
    cancelledAt: {
        type: Date
    },
    cancelsAt: {
        type: Date
    },
    lastPaidAt: {
        type: Date
    },
    nextBillingDate: {
        type: Date
    },
    paymentFailedCount: {
        type: Number,
        default: 0
    },
    trialEndsAt: {
        type: Date
    },
    metadata: {
        type: Map,
        of: mongoose.Schema.Types.Mixed
    }
}, {
    timestamps: true
});

// Indexes
subscriptionSchema.index({ userId: 1, status: 1 });
subscriptionSchema.index({ stripeSubscriptionId: 1 });
subscriptionSchema.index({ paystackSubscriptionCode: 1 });
subscriptionSchema.index({ endDate: 1 });

// Check if subscription is active
subscriptionSchema.methods.isActive = function() {
    return this.status === 'active' && 
           (!this.endDate || this.endDate > new Date());
};

// Check if subscription is on trial
subscriptionSchema.methods.isOnTrial = function() {
    return this.trialEndsAt && this.trialEndsAt > new Date();
};

// Get remaining trades for current period
subscriptionSchema.methods.getRemainingTrades = async function() {
    const Trade = require('./Trade');
    const periodStart = this.currentPeriodStart || this.startDate;
    
    const tradesCount = await Trade.countDocuments({
        userId: this.userId,
        createdAt: { $gte: periodStart },
        status: 'CLOSED'
    });
    
    return Math.max(0, this.features.tradesPerMonth - tradesCount);
};

// Static method to get plan limits
subscriptionSchema.statics.getPlanLimits = function(plan) {
    const limits = {
        free: {
            tradesPerMonth: 50,
            maxPositionSize: 1000,
            apiAccess: false,
            prioritySupport: false,
            advancedSignals: false,
            riskManagement: false,
            customIndicators: false
        },
        pro: {
            tradesPerMonth: 500,
            maxPositionSize: 50000,
            apiAccess: true,
            prioritySupport: false,
            advancedSignals: true,
            riskManagement: true,
            customIndicators: false
        },
        enterprise: {
            tradesPerMonth: -1, // unlimited
            maxPositionSize: 1000000,
            apiAccess: true,
            prioritySupport: true,
            advancedSignals: true,
            riskManagement: true,
            customIndicators: true
        }
    };
    
    return limits[plan] || limits.free;
};

// Auto-upgrade/downgrade based on usage
subscriptionSchema.statics.autoAdjustPlan = async function(userId) {
    const subscription = await this.findOne({ userId, status: 'active' });
    if (!subscription) return null;
    
    const tradesUsed = await subscription.getRemainingTrades();
    const tradesLimit = subscription.features.tradesPerMonth;
    
    if (tradesLimit !== -1 && tradesUsed <= 0) {
        // Upgrade to next plan
        const nextPlan = subscription.plan === 'free' ? 'pro' : 'enterprise';
        subscription.plan = nextPlan;
        subscription.features = this.getPlanLimits(nextPlan);
        await subscription.save();
        
        return { upgraded: true, newPlan: nextPlan };
    }
    
    return { upgraded: false };
};

const Subscription = mongoose.model('Subscription', subscriptionSchema);

module.exports = Subscription;