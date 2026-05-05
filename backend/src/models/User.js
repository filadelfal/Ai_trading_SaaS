/**
 * User Model - Authentication and Profile
 */
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const userSchema = new mongoose.Schema({
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
        index: true,
        match: [/^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/, 'Please fill a valid email address']
    },
    password: {
        type: String,
        required: true,
        minlength: 8,
        select: false
    },
    firstName: {
        type: String,
        required: true,
        trim: true
    },
    lastName: {
        type: String,
        required: true,
        trim: true
    },
    phoneNumber: {
        type: String,
        sparse: true
    },
    role: {
        type: String,
        enum: ['user', 'trader', 'admin', 'super_admin'],
        default: 'user'
    },
    status: {
        type: String,
        enum: ['active', 'inactive', 'suspended', 'banned'],
        default: 'active'
    },
    emailVerified: {
        type: Boolean,
        default: false
    },
    phoneVerified: {
        type: Boolean,
        default: false
    },
    kycStatus: {
        type: String,
        enum: ['pending', 'verified', 'rejected', 'not_submitted'],
        default: 'not_submitted'
    },
    twoFactorEnabled: {
        type: Boolean,
        default: false
    },
    twoFactorSecret: {
        type: String,
        select: false
    },
    apiKey: {
        type: String,
        unique: true,
        sparse: true
    },
    apiSecret: {
        type: String,
        select: false
    },
    referralCode: {
        type: String,
        unique: true
    },
    referredBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    settings: {
        notifications: {
            email: { type: Boolean, default: true },
            push: { type: Boolean, default: true },
            telegram: { type: Boolean, default: false },
            whatsapp: { type: Boolean, default: false }
        },
        language: { type: String, default: 'en' },
        timezone: { type: String, default: 'UTC' },
        riskLevel: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' }
    },
    lastLogin: {
        type: Date
    },
    lastIP: {
        type: String
    },
    failedLoginAttempts: {
        type: Number,
        default: 0,
        select: false
    },
    lockedUntil: {
        type: Date,
        select: false
    },
    passwordResetToken: String,
    passwordResetExpires: Date,
    emailVerificationToken: String,
    emailVerificationExpires: Date,
    metadata: {
        type: Map,
        of: mongoose.Schema.Types.Mixed
    },
    createdAt: {
        type: Date,
        default: Date.now
    },
    updatedAt: {
        type: Date,
        default: Date.now
    }
}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Indexes
userSchema.index({ email: 1 });
userSchema.index({ referralCode: 1 });
userSchema.index({ apiKey: 1 });
userSchema.index({ status: 1, createdAt: -1 });

// Virtual for full name
userSchema.virtual('fullName').get(function() {
    return `${this.firstName} ${this.lastName}`;
});

// Virtual for trades
userSchema.virtual('trades', {
    ref: 'Trade',
    localField: '_id',
    foreignField: 'userId',
    justOne: false
});

// Virtual for subscription
userSchema.virtual('subscription', {
    ref: 'Subscription',
    localField: '_id',
    foreignField: 'userId',
    justOne: true
});

// Hash password before saving
userSchema.pre('save', async function(next) {
    if (!this.isModified('password')) return next();
    
    try {
        const salt = await bcrypt.genSalt(12);
        this.password = await bcrypt.hash(this.password, salt);
        next();
    } catch (error) {
        next(error);
    }
});

// Update timestamps
userSchema.pre('save', function(next) {
    this.updatedAt = Date.now();
    next();
});

// Generate API key
userSchema.pre('save', async function(next) {
    if (!this.apiKey) {
        this.apiKey = crypto.randomBytes(32).toString('hex');
        this.apiSecret = crypto.randomBytes(64).toString('hex');
    }
    if (!this.referralCode) {
        this.referralCode = crypto.randomBytes(8).toString('hex').toUpperCase();
    }
    next();
});

// Compare password method
userSchema.methods.comparePassword = async function(candidatePassword) {
    return await bcrypt.compare(candidatePassword, this.password);
};

// Generate JWT token
userSchema.methods.generateAuthToken = function() {
    const jwt = require('jsonwebtoken');
    return jwt.sign(
        { 
            id: this._id, 
            email: this.email, 
            role: this.role 
        },
        process.env.JWT_SECRET,
        { expiresIn: '7d' }
    );
};

// Generate refresh token
userSchema.methods.generateRefreshToken = function() {
    const jwt = require('jsonwebtoken');
    return jwt.sign(
        { id: this._id },
        process.env.JWT_REFRESH_SECRET,
        { expiresIn: '30d' }
    );
};

// Generate password reset token
userSchema.methods.generatePasswordResetToken = function() {
    const resetToken = crypto.randomBytes(32).toString('hex');
    this.passwordResetToken = crypto
        .createHash('sha256')
        .update(resetToken)
        .digest('hex');
    this.passwordResetExpires = Date.now() + 3600000; // 1 hour
    return resetToken;
};

// Generate email verification token
userSchema.methods.generateEmailVerificationToken = function() {
    const verifyToken = crypto.randomBytes(32).toString('hex');
    this.emailVerificationToken = crypto
        .createHash('sha256')
        .update(verifyToken)
        .digest('hex');
    this.emailVerificationExpires = Date.now() + 86400000; // 24 hours
    return verifyToken;
};

// Check if account is locked
userSchema.methods.isLocked = function() {
    return this.lockedUntil && this.lockedUntil > Date.now();
};

// Increment failed login attempts
userSchema.methods.incrementLoginAttempts = async function() {
    this.failedLoginAttempts += 1;
    
    if (this.failedLoginAttempts >= 5) {
        this.lockedUntil = Date.now() + 15 * 60 * 1000; // Lock for 15 minutes
    }
    
    await this.save();
};

// Reset login attempts
userSchema.methods.resetLoginAttempts = async function() {
    this.failedLoginAttempts = 0;
    this.lockedUntil = null;
    await this.save();
};

// Static method to find by email
userSchema.statics.findByEmail = function(email) {
    return this.findOne({ email }).select('+password +failedLoginAttempts +lockedUntil');
};

// Static method to find by API key
userSchema.statics.findByApiKey = function(apiKey) {
    return this.findOne({ apiKey, status: 'active' });
};

const User = mongoose.model('User', userSchema);

module.exports = User;