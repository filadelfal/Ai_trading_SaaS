/**
 * Stripe Payment Integration
 * Handles subscriptions, one-time payments, and payment processing
 */
const Stripe = require('stripe');
const { logger } = require('../../utils/logger');
const User = require('../../models/User');
const Subscription = require('../../models/Subscription');

class StripeService {
    constructor() {
        this.stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
            apiVersion: '2023-10-16',
            maxNetworkRetries: 3,
            timeout: 30000
        });
        
        this.webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
        
        // Pricing plans
        this.plans = {
            free: {
                priceId: null,
                amount: 0,
                features: {
                    tradesPerMonth: 50,
                    maxPositionSize: 1000,
                    apiAccess: false,
                    prioritySupport: false
                }
            },
            pro: {
                priceId: process.env.STRIPE_PRO_PRICE_ID,
                amount: 49.99,
                features: {
                    tradesPerMonth: 500,
                    maxPositionSize: 50000,
                    apiAccess: true,
                    prioritySupport: false
                }
            },
            enterprise: {
                priceId: process.env.STRIPE_ENTERPRISE_PRICE_ID,
                amount: 299.99,
                features: {
                    tradesPerMonth: -1, // unlimited
                    maxPositionSize: 1000000,
                    apiAccess: true,
                    prioritySupport: true
                }
            }
        };
    }

    /**
     * Create a payment intent for one-time payment
     * @param {Object} params - Payment parameters
     * @returns {Promise<Object>} Payment intent
     */
    async createPaymentIntent({ userId, amount, currency = 'usd', metadata = {} }) {
        try {
            const user = await User.findById(userId);
            
            const paymentIntent = await this.stripe.paymentIntents.create({
                amount: Math.round(amount * 100), // Convert to cents
                currency,
                metadata: {
                    userId: userId.toString(),
                    userEmail: user.email,
                    ...metadata
                },
                receipt_email: user.email,
                statement_descriptor: 'AI Trading Platform',
                statement_descriptor_suffix: 'Subscription'
            });

            logger.info(`Payment intent created for user ${userId}: ${paymentIntent.id}`);
            
            return {
                success: true,
                clientSecret: paymentIntent.client_secret,
                paymentIntentId: paymentIntent.id,
                amount,
                currency
            };
        } catch (error) {
            logger.error('Stripe payment intent error:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Create a subscription for a user
     * @param {Object} params - Subscription parameters
     * @returns {Promise<Object>} Subscription details
     */
    async createSubscription({ userId, plan, paymentMethodId }) {
        try {
            const user = await User.findById(userId);
            
            if (!user) {
                throw new Error('User not found');
            }
            
            const planConfig = this.plans[plan];
            if (!planConfig || !planConfig.priceId) {
                throw new Error('Invalid plan');
            }
            
            // Create or get customer
            let customerId = user.metadata?.get('stripeCustomerId');
            
            if (!customerId) {
                const customer = await this.stripe.customers.create({
                    email: user.email,
                    name: `${user.firstName} ${user.lastName}`,
                    phone: user.phoneNumber,
                    metadata: {
                        userId: userId.toString()
                    }
                });
                
                customerId = customer.id;
                user.metadata.set('stripeCustomerId', customerId);
                await user.save();
            }
            
            // Attach payment method
            await this.stripe.paymentMethods.attach(paymentMethodId, {
                customer: customerId
            });
            
            // Set as default payment method
            await this.stripe.customers.update(customerId, {
                invoice_settings: {
                    default_payment_method: paymentMethodId
                }
            });
            
            // Create subscription
            const subscription = await this.stripe.subscriptions.create({
                customer: customerId,
                items: [{ price: planConfig.priceId }],
                payment_behavior: 'default_incomplete',
                expand: ['latest_invoice.payment_intent'],
                metadata: {
                    userId: userId.toString(),
                    plan
                }
            });
            
            // Save subscription in database
            const dbSubscription = new Subscription({
                userId,
                stripeSubscriptionId: subscription.id,
                stripeCustomerId: customerId,
                plan,
                status: 'pending',
                startDate: new Date(),
                endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                amount: planConfig.amount,
                features: planConfig.features
            });
            
            await dbSubscription.save();
            
            logger.info(`Subscription created for user ${userId}: ${subscription.id}`);
            
            return {
                success: true,
                subscriptionId: subscription.id,
                clientSecret: subscription.latest_invoice?.payment_intent?.client_secret,
                status: subscription.status
            };
        } catch (error) {
            logger.error('Stripe subscription error:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Cancel subscription
     * @param {string} userId - User ID
     * @returns {Promise<Object>} Cancellation result
     */
    async cancelSubscription(userId) {
        try {
            const subscription = await Subscription.findOne({ 
                userId, 
                status: 'active' 
            });
            
            if (!subscription) {
                throw new Error('No active subscription found');
            }
            
            // Cancel at period end
            const cancelled = await this.stripe.subscriptions.update(
                subscription.stripeSubscriptionId,
                {
                    cancel_at_period_end: true,
                    metadata: { cancelledBy: userId }
                }
            );
            
            subscription.status = 'cancelling';
            subscription.cancelsAt = new Date(cancelled.current_period_end * 1000);
            await subscription.save();
            
            logger.info(`Subscription cancelled for user ${userId}`);
            
            return {
                success: true,
                cancelsAt: subscription.cancelsAt,
                message: 'Subscription will be cancelled at period end'
            };
        } catch (error) {
            logger.error('Stripe cancellation error:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Update subscription plan
     * @param {string} userId - User ID
     * @param {string} newPlan - New plan name
     * @returns {Promise<Object>} Update result
     */
    async updateSubscription(userId, newPlan) {
        try {
            const subscription = await Subscription.findOne({ 
                userId, 
                status: 'active' 
            });
            
            if (!subscription) {
                throw new Error('No active subscription found');
            }
            
            const planConfig = this.plans[newPlan];
            if (!planConfig || !planConfig.priceId) {
                throw new Error('Invalid plan');
            }
            
            const updated = await this.stripe.subscriptions.update(
                subscription.stripeSubscriptionId,
                {
                    items: [{
                        id: subscription.stripeSubscriptionItemId,
                        price: planConfig.priceId
                    }],
                    proration_behavior: 'create_prorations',
                    metadata: { updatedPlan: newPlan }
                }
            );
            
            subscription.plan = newPlan;
            subscription.amount = planConfig.amount;
            subscription.features = planConfig.features;
            await subscription.save();
            
            logger.info(`Subscription updated for user ${userId} to ${newPlan}`);
            
            return {
                success: true,
                plan: newPlan,
                amount: planConfig.amount,
                nextBillingDate: new Date(updated.current_period_end * 1000)
            };
        } catch (error) {
            logger.error('Stripe update error:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Handle Stripe webhook events
     * @param {Object} event - Stripe webhook event
     * @returns {Promise<Object>} Webhook result
     */
    async handleWebhook(event) {
        try {
            switch (event.type) {
                case 'payment_intent.succeeded':
                    await this.handlePaymentSuccess(event.data.object);
                    break;
                    
                case 'payment_intent.payment_failed':
                    await this.handlePaymentFailure(event.data.object);
                    break;
                    
                case 'customer.subscription.created':
                    await this.handleSubscriptionCreated(event.data.object);
                    break;
                    
                case 'customer.subscription.updated':
                    await this.handleSubscriptionUpdated(event.data.object);
                    break;
                    
                case 'customer.subscription.deleted':
                    await this.handleSubscriptionDeleted(event.data.object);
                    break;
                    
                case 'invoice.payment_succeeded':
                    await this.handleInvoicePaid(event.data.object);
                    break;
                    
                case 'invoice.payment_failed':
                    await this.handleInvoiceFailed(event.data.object);
                    break;
                    
                default:
                    logger.info(`Unhandled event type: ${event.type}`);
            }
            
            return { received: true };
        } catch (error) {
            logger.error('Webhook handling error:', error);
            throw error;
        }
    }

    /**
     * Handle successful payment
     */
    async handlePaymentSuccess(paymentIntent) {
        const userId = paymentIntent.metadata.userId;
        const amount = paymentIntent.amount / 100;
        
        // Update user balance
        await User.findByIdAndUpdate(userId, {
            $inc: { 'metadata.balance': amount }
        });
        
        logger.info(`Payment successful for user ${userId}: $${amount}`);
    }

    /**
     * Handle payment failure
     */
    async handlePaymentFailure(paymentIntent) {
        const userId = paymentIntent.metadata.userId;
        
        logger.warn(`Payment failed for user ${userId}: ${paymentIntent.last_payment_error?.message}`);
        
        // Notify user via email/telegram
        await this.notifyPaymentFailure(userId, paymentIntent);
    }

    /**
     * Handle subscription created
     */
    async handleSubscriptionCreated(subscription) {
        const userId = subscription.metadata.userId;
        
        await Subscription.findOneAndUpdate(
            { stripeSubscriptionId: subscription.id },
            {
                status: 'active',
                stripeSubscriptionItemId: subscription.items.data[0].id,
                currentPeriodStart: new Date(subscription.current_period_start * 1000),
                currentPeriodEnd: new Date(subscription.current_period_end * 1000)
            }
        );
        
        logger.info(`Subscription activated for user ${userId}`);
        
        // Notify user
        await this.notifySubscriptionActivated(userId, subscription);
    }

    /**
     * Handle subscription updated
     */
    async handleSubscriptionUpdated(subscription) {
        const userId = subscription.metadata.userId;
        
        await Subscription.findOneAndUpdate(
            { stripeSubscriptionId: subscription.id },
            {
                status: subscription.cancel_at_period_end ? 'cancelling' : 'active',
                currentPeriodStart: new Date(subscription.current_period_start * 1000),
                currentPeriodEnd: new Date(subscription.current_period_end * 1000)
            }
        );
        
        logger.info(`Subscription updated for user ${userId}`);
    }

    /**
     * Handle subscription deleted
     */
    async handleSubscriptionDeleted(subscription) {
        const userId = subscription.metadata.userId;
        
        await Subscription.findOneAndUpdate(
            { stripeSubscriptionId: subscription.id },
            {
                status: 'cancelled',
                cancelledAt: new Date()
            }
        );
        
        logger.info(`Subscription cancelled for user ${userId}`);
        
        // Downgrade to free plan
        await this.downgradeToFree(userId);
    }

    /**
     * Handle invoice paid
     */
    async handleInvoicePaid(invoice) {
        const subscriptionId = invoice.subscription;
        const subscription = await Subscription.findOne({ 
            stripeSubscriptionId: subscriptionId 
        });
        
        if (subscription) {
            subscription.lastPaidAt = new Date();
            subscription.nextBillingDate = new Date(invoice.next_payment_attempt * 1000);
            await subscription.save();
            
            logger.info(`Invoice paid for user ${subscription.userId}`);
        }
    }

    /**
     * Handle invoice failed
     */
    async handleInvoiceFailed(invoice) {
        const subscriptionId = invoice.subscription;
        const subscription = await Subscription.findOne({ 
            stripeSubscriptionId: subscriptionId 
        });
        
        if (subscription) {
            subscription.paymentFailedCount = (subscription.paymentFailedCount || 0) + 1;
            
            if (subscription.paymentFailedCount >= 3) {
                subscription.status = 'past_due';
                // Retry payment in 3 days
                setTimeout(() => this.retryPayment(subscriptionId), 3 * 24 * 60 * 60 * 1000);
            }
            
            await subscription.save();
            
            logger.warn(`Invoice failed for user ${subscription.userId}`);
        }
    }

    /**
     * Retry failed payment
     */
    async retryPayment(subscriptionId) {
        try {
            await this.stripe.invoices.pay(subscriptionId);
            logger.info(`Payment retry successful for ${subscriptionId}`);
        } catch (error) {
            logger.error(`Payment retry failed for ${subscriptionId}:`, error);
        }
    }

    /**
     * Get customer portal URL
     * @param {string} userId - User ID
     * @returns {Promise<Object>} Portal URL
     */
    async getCustomerPortalUrl(userId) {
        try {
            const user = await User.findById(userId);
            const customerId = user.metadata?.get('stripeCustomerId');
            
            if (!customerId) {
                throw new Error('No Stripe customer found');
            }
            
            const session = await this.stripe.billingPortal.sessions.create({
                customer: customerId,
                return_url: `${process.env.FRONTEND_URL}/dashboard`
            });
            
            return {
                success: true,
                url: session.url
            };
        } catch (error) {
            logger.error('Customer portal error:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Get payment methods for user
     * @param {string} userId - User ID
     * @returns {Promise<Array>} Payment methods
     */
    async getPaymentMethods(userId) {
        try {
            const user = await User.findById(userId);
            const customerId = user.metadata?.get('stripeCustomerId');
            
            if (!customerId) {
                return { success: true, paymentMethods: [] };
            }
            
            const paymentMethods = await this.stripe.paymentMethods.list({
                customer: customerId,
                type: 'card'
            });
            
            return {
                success: true,
                paymentMethods: paymentMethods.data.map(pm => ({
                    id: pm.id,
                    brand: pm.card.brand,
                    last4: pm.card.last4,
                    expMonth: pm.card.exp_month,
                    expYear: pm.card.exp_year,
                    isDefault: pm.metadata?.isDefault || false
                }))
            };
        } catch (error) {
            logger.error('Get payment methods error:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Delete payment method
     * @param {string} userId - User ID
     * @param {string} paymentMethodId - Payment method ID
     * @returns {Promise<Object>} Deletion result
     */
    async deletePaymentMethod(userId, paymentMethodId) {
        try {
            await this.stripe.paymentMethods.detach(paymentMethodId);
            
            logger.info(`Payment method ${paymentMethodId} deleted for user ${userId}`);
            
            return {
                success: true,
                message: 'Payment method deleted'
            };
        } catch (error) {
            logger.error('Delete payment method error:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    // Notification methods (implement based on your notification system)
    async notifyPaymentFailure(userId, paymentIntent) {
        // Implement email/telegram notification
        logger.info(`Notifying user ${userId} of payment failure`);
    }

    async notifySubscriptionActivated(userId, subscription) {
        // Implement email/telegram notification
        logger.info(`Notifying user ${userId} of subscription activation`);
    }

    async downgradeToFree(userId) {
        // Implement downgrade logic
        logger.info(`Downgrading user ${userId} to free plan`);
    }
}

module.exports = { StripeService };