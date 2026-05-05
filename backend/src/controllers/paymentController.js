/**
 * Payment Controller - Subscriptions & Billing
 */
const User = require('../models/User');
const Subscription = require('../models/Subscription');
const { StripeService } = require('../services/payments/stripe');
const { PaystackService } = require('../services/payments/paystack');
const { logger } = require('../utils/logger');

class PaymentController {
    constructor() {
        this.stripe = new StripeService();
        this.paystack = new PaystackService();
    }

    /**
     * Create checkout session
     * @route POST /api/payments/create-checkout
     */
    async createCheckout(req, res) {
        try {
            const { plan, paymentMethod = 'stripe', successUrl, cancelUrl } = req.body;
            const userId = req.user.id;

            const plans = {
                pro: { amount: 49, priceId: process.env.STRIPE_PRO_PRICE_ID },
                enterprise: { amount: 299, priceId: process.env.STRIPE_ENTERPRISE_PRICE_ID }
            };

            if (!plans[plan]) {
                return res.status(400).json({
                    success: false,
                    error: 'Invalid plan selected'
                });
            }

            if (paymentMethod === 'stripe') {
                const session = await this.stripe.createCheckoutSession({
                    userId,
                    priceId: plans[plan].priceId,
                    successUrl,
                    cancelUrl
                });

                return res.json({
                    success: true,
                    sessionId: session.id,
                    url: session.url
                });
            } else if (paymentMethod === 'paystack') {
                const user = await User.findById(userId);
                const result = await this.paystack.initializeTransaction({
                    userId,
                    amount: plans[plan].amount,
                    email: user.email,
                    plan,
                    callbackUrl: successUrl
                });

                return res.json({
                    success: true,
                    authorizationUrl: result.authorizationUrl,
                    reference: result.reference
                });
            }

            return res.status(400).json({
                success: false,
                error: 'Invalid payment method'
            });

        } catch (error) {
            logger.error('Create checkout error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    /**
     * Verify payment
     * @route GET /api/payments/verify
     */
    async verifyPayment(req, res) {
        try {
            const { reference, paymentMethod = 'stripe' } = req.query;

            let result;
            if (paymentMethod === 'stripe') {
                result = await this.stripe.verifyPaymentIntent(reference);
            } else {
                result = await this.paystack.verifyTransaction(reference);
            }

            if (!result.success) {
                return res.status(400).json({
                    success: false,
                    error: result.error
                });
            }

            // Update user subscription
            const subscription = await Subscription.findOneAndUpdate(
                { userId: result.userId, status: 'pending' },
                {
                    status: 'active',
                    currentPeriodStart: new Date(),
                    currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                    lastPaidAt: new Date()
                },
                { new: true }
            );

            res.json({
                success: true,
                subscription,
                transaction: result.transaction
            });

        } catch (error) {
            logger.error('Verify payment error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    /**
     * Cancel subscription
     * @route POST /api/payments/cancel-subscription
     */
    async cancelSubscription(req, res) {
        try {
            const { subscriptionId, paymentMethod = 'stripe' } = req.body;
            const userId = req.user.id;

            let result;
            if (paymentMethod === 'stripe') {
                result = await this.stripe.cancelSubscription(subscriptionId);
            } else {
                result = await this.paystack.cancelSubscription(subscriptionId);
            }

            if (!result.success) {
                return res.status(400).json({
                    success: false,
                    error: result.error
                });
            }

            await Subscription.findOneAndUpdate(
                { userId, status: 'active' },
                {
                    status: 'cancelled',
                    cancelledAt: new Date(),
                    cancelsAt: result.cancelsAt
                }
            );

            res.json({
                success: true,
                message: 'Subscription cancelled',
                cancelsAt: result.cancelsAt
            });

        } catch (error) {
            logger.error('Cancel subscription error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    /**
     * Get subscription details
     * @route GET /api/payments/subscription
     */
    async getSubscription(req, res) {
        try {
            const userId = req.user.id;
            
            const subscription = await Subscription.findOne({ userId, status: 'active' });
            
            if (!subscription) {
                return res.json({
                    success: true,
                    subscription: null,
                    message: 'No active subscription'
                });
            }

            const remainingTrades = await subscription.getRemainingTrades();
            
            res.json({
                success: true,
                subscription: {
                    plan: subscription.plan,
                    status: subscription.status,
                    features: subscription.features,
                    currentPeriodEnd: subscription.currentPeriodEnd,
                    remainingTrades,
                    isOnTrial: subscription.isOnTrial()
                }
            });

        } catch (error) {
            logger.error('Get subscription error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    /**
     * Get billing history
     * @route GET /api/payments/history
     */
    async getBillingHistory(req, res) {
        try {
            const userId = req.user.id;
            
            // Get from Stripe
            const user = await User.findById(userId);
            const stripeHistory = await this.stripe.getPaymentHistory(user.stripeCustomerId);
            
            // Get from Paystack
            const paystackHistory = await this.paystack.getTransactionHistory(user.email);
            
            res.json({
                success: true,
                history: {
                    stripe: stripeHistory,
                    paystack: paystackHistory
                }
            });

        } catch (error) {
            logger.error('Get billing history error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    /**
     * Webhook handler for Stripe
     * @route POST /api/payments/webhook/stripe
     */
    async stripeWebhook(req, res) {
        const sig = req.headers['stripe-signature'];
        
        try {
            const event = await this.stripe.constructWebhookEvent(req.body, sig);
            await this.stripe.handleWebhook(event);
            
            res.json({ received: true });
        } catch (error) {
            logger.error('Stripe webhook error:', error);
            res.status(400).json({ error: error.message });
        }
    }

    /**
     * Webhook handler for Paystack
     * @route POST /api/payments/webhook/paystack
     */
    async paystackWebhook(req, res) {
        try {
            const event = req.body;
            await this.paystack.handleWebhook(event);
            
            res.json({ received: true });
        } catch (error) {
            logger.error('Paystack webhook error:', error);
            res.status(400).json({ error: error.message });
        }
    }

    /**
     * Get customer portal URL
     * @route GET /api/payments/portal
     */
    async getCustomerPortal(req, res) {
        try {
            const userId = req.user.id;
            const user = await User.findById(userId);
            
            const portalUrl = await this.stripe.getCustomerPortalUrl(user.stripeCustomerId);
            
            res.json({
                success: true,
                url: portalUrl
            });

        } catch (error) {
            logger.error('Get customer portal error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }
}

module.exports = new PaymentController();