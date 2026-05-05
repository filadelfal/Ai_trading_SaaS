const express = require('express');
const router = express.Router();
const { logger } = require('../utils/logger');

// Generic webhook handler for external services
router.post('/:service', async (req, res) => {
    try {
        const { service } = req.params;
        logger.info(`Webhook received from ${service}`, { body: req.body });
        
        // Process webhook based on service
        switch(service) {
            case 'stripe':
                // Process Stripe webhook
                break;
            case 'paystack':
                // Process Paystack webhook
                break;
            case 'tradingview':
                // Process TradingView alert
                break;
            default:
                logger.warn(`Unknown webhook service: ${service}`);
        }
        
        res.json({ received: true });
    } catch (error) {
        logger.error('Webhook error:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;