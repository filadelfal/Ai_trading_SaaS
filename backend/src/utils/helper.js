const moment = require('moment');

function formatCurrency(amount, currency = 'USD') {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: currency
    }).format(amount);
}

function formatPercentage(value) {
    return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

function formatDateTime(date) {
    return moment(date).format('YYYY-MM-DD HH:mm:ss');
}

function generateOrderId() {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 8);
    return `ORD_${timestamp}_${random}`.toUpperCase();
}

function calculatePnL(entryPrice, exitPrice, quantity, action) {
    const multiplier = action === 'BUY' ? 1 : -1;
    return multiplier * (exitPrice - entryPrice) * quantity;
}

function calculateRiskReward(entryPrice, stopLoss, takeProfit) {
    const risk = Math.abs(entryPrice - stopLoss);
    const reward = Math.abs(takeProfit - entryPrice);
    return reward / risk;
}

function validateEmail(email) {
    const re = /^[^\s@]+@([^\s@.,]+\.)+[^\s@.,]{2,}$/;
    return re.test(email);
}

function sanitizeInput(str) {
    if (!str) return '';
    return str.replace(/[<>]/g, '').trim().slice(0, 1000);
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function retry(fn, retries = 3, delay = 1000) {
    return new Promise((resolve, reject) => {
        fn().catch(err => {
            if (retries <= 0) reject(err);
            else setTimeout(() => retry(fn, retries - 1, delay).then(resolve, reject), delay);
        }).then(resolve);
    });
}

module.exports = {
    formatCurrency,
    formatPercentage,
    formatDateTime,
    generateOrderId,
    calculatePnL,
    calculateRiskReward,
    validateEmail,
    sanitizeInput,
    sleep,
    retry
};