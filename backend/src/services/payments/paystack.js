/**
 * Paystack Payment Integration (African Markets)
 * Handles subscriptions and one-time payments for African users
 */
const axios = require('axios');
const { logger } = require('../../utils/logger');
const User = require('../../models/User');
const Subscription = require('../../models/Subscription');

class PaystackService {
    constructor() {
        this.baseURL = 'https://api.paystack.co';
        this.secretKey = process.env.PAYSTACK_SECRET_KEY;
        this.client = axios.create({
            baseURL: this.baseURL,
            headers: {
                Authorization: `Bearer ${this.secretKey}`,
                'Content-Type': 'application/json'
            },
            timeout: 30000
        });
        
        this.plans = {
            free: {
                planCode: null,
                amount: 0,
                features: {
                    tradesPerMonth: 50,
                    maxPositionSize: 1000,
                    apiAccess: false
                }
            },
            pro: {
                planCode: process.env.PAYSTACK_PRO_PLAN_CODE,
                amount: 49900, // NGN 49,900
                features: {
                    tradesPerMonth: 500,
                    maxPositionSize: 50000,
                    apiAccess: true
                }
            },
            enterprise: {
                planCode: process.env.PAYSTACK_ENTERPRISE_PLAN_CODE,
                amount: 299900, // NGN 299,900
                features: {
                    tradesPerMonth: -1,
                    maxPositionSize: 1000000,
                    apiAccess: true
                }
            }
        };
    }

    /**
     * Initialize transaction
     * @param {Object} params - Transaction parameters
     * @returns {Promise<Object>} Transaction initialization
     */
    async initializeTransaction({ userId, amount, email, plan, callbackUrl }) {
        try {
            const user = await User.findById(userId);
            
            const response = await this.client.post('/transaction/initialize', {
                email: email || user.email,
                amount: Math.round(amount * 100), // Convert to kobo
                currency: 'NGN',
                callback_url: callbackUrl || `${process.env.FRONTEND_URL}/payment/verify`,
                metadata: {
                    userId: userId.toString(),
                    plan,
                    custom_fields: [
                        {
                            display_name: "User ID",
                            variable_name: "user_id",
                            value: userId.toString()
                        },
                        {
                            display_name: "Plan",
                            variable_name: "plan",
                            value: plan
                        }
                    ]
                }
            });
            
            logger.info(`Transaction initialized for user ${userId}: ${response.data.data.reference}`);
            
            return {
                success: true,
                authorizationUrl: response.data.data.authorization_url,
                reference: response.data.data.reference,
                accessCode: response.data.data.access_code
            };
        } catch (error) {
            logger.error('Paystack initialization error:', error);
            return {
                success: false,
                error: error.response?.data?.message || error.message
            };
        }
    }

    /**
     * Verify transaction
     * @param {string} reference - Transaction reference
     * @returns {Promise<Object>} Verification result
     */
    async verifyTransaction(reference) {
        try {
            const response = await this.client.get(`/transaction/verify/${reference}`);
            
            const transaction = response.data.data;
            
            if (transaction.status === 'success') {
                const userId = transaction.metadata.userId;
                const plan = transaction.metadata.plan;
                const amount = transaction.amount / 100;
                
                // Update user balance
                await User.findByIdAndUpdate(userId, {
                    $inc: { 'metadata.balance': amount }
                });
                
                // Create subscription if applicable
                if (plan && plan !== 'free') {
                    await this.createSubscription({
                        userId,
                        plan,
                        transactionReference: reference,
                        amount
                    });
                }
                
                logger.info(`Transaction verified for user ${userId}: ${reference}`);
                
                return {
                    success: true,
                    transaction: {
                        reference: transaction.reference,
                        amount,
                        status: transaction.status,
                        paidAt: transaction.paid_at
                    }
                };
            }
            
            return {
                success: false,
                status: transaction.status,
                message: 'Transaction not successful'
            };
        } catch (error) {
            logger.error('Paystack verification error:', error);
            return {
                success: false,
                error: error.response?.data?.message || error.message
            };
        }
    }

    /**
     * Create subscription
     * @param {Object} params - Subscription parameters
     * @returns {Promise<Object>} Subscription result
     */
    async createSubscription({ userId, plan, transactionReference, amount }) {
        try {
            const user = await User.findById(userId);
            const planConfig = this.plans[plan];
            
            if (!planConfig || !planConfig.planCode) {
                throw new Error('Invalid plan');
            }
            
            // Create subscription on Paystack
            const response = await this.client.post('/subscription/create', {
                customer: user.email,
                plan: planConfig.planCode,
                authorization: transactionReference,
                start_date: new Date().toISOString()
            });
            
            const subscription = new Subscription({
                userId,
                paystackSubscriptionCode: response.data.data.subscription_code,
                paystackCustomerCode: response.data.data.customer.customer_code,
                plan,
                status: 'active',
                startDate: new Date(),
                endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                amount,
                features: planConfig.features,
                paymentProvider: 'paystack'
            });
            
            await subscription.save();
            
            logger.info(`Subscription created for user ${userId} via Paystack`);
            
            return {
                success: true,
                subscriptionCode: response.data.data.subscription_code,
                subscription
            };
        } catch (error) {
            logger.error('Paystack subscription creation error:', error);
            return {
                success: false,
                error: error.response?.data?.message || error.message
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
                status: 'active',
                paymentProvider: 'paystack'
            });
            
            if (!subscription) {
                throw new Error('No active Paystack subscription found');
            }
            
            const response = await this.client.post('/subscription/disable', {
                code: subscription.paystackSubscriptionCode,
                token: subscription.paystackCustomerCode
            });
            
            subscription.status = 'cancelled';
            subscription.cancelledAt = new Date();
            await subscription.save();
            
            logger.info(`Paystack subscription cancelled for user ${userId}`);
            
            return {
                success: true,
                message: 'Subscription cancelled successfully'
            };
        } catch (error) {
            logger.error('Paystack cancellation error:', error);
            return {
                success: false,
                error: error.response?.data?.message || error.message
            };
        }
    }

    /**
     * Get bank list
     * @returns {Promise<Array>} List of banks
     */
    async getBankList() {
        try {
            const response = await this.client.get('/bank');
            
            return {
                success: true,
                banks: response.data.data.map(bank => ({
                    code: bank.code,
                    name: bank.name,
                    slug: bank.slug
                }))
            };
        } catch (error) {
            logger.error('Get bank list error:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Resolve account number
     * @param {string} accountNumber - Account number
     * @param {string} bankCode - Bank code
     * @returns {Promise<Object>} Account details
     */
    async resolveAccountNumber(accountNumber, bankCode) {
        try {
            const response = await this.client.get('/bank/resolve', {
                params: {
                    account_number: accountNumber,
                    bank_code: bankCode
                }
            });
            
            return {
                success: true,
                accountName: response.data.data.account_name,
                accountNumber: response.data.data.account_number
            };
        } catch (error) {
            logger.error('Resolve account error:', error);
            return {
                success: false,
                error: error.response?.data?.message || error.message
            };
        }
    }

    /**
     * Initiate withdrawal
     * @param {Object} params - Withdrawal parameters
     * @returns {Promise<Object>} Withdrawal result
     */
    async initiateWithdrawal({ userId, amount, bankCode, accountNumber, accountName }) {
        try {
            const user = await User.findById(userId);
            const balance = user.metadata?.get('balance') || 0;
            
            if (amount > balance) {
                return {
                    success: false,
                    error: 'Insufficient balance'
                };
            }
            
            const response = await this.client.post('/transfer', {
                source: 'balance',
                amount: Math.round(amount * 100),
                recipient: {
                    type: 'nuban',
                    name: accountName,
                    account_number: accountNumber,
                    bank_code: bankCode,
                    currency: 'NGN'
                },
                reason: `Withdrawal for user ${userId}`
            });
            
            if (response.data.status) {
                // Deduct from balance
                await User.findByIdAndUpdate(userId, {
                    $inc: { 'metadata.balance': -amount }
                });
                
                logger.info(`Withdrawal initiated for user ${userId}: ${amount} NGN`);
                
                return {
                    success: true,
                    transferCode: response.data.data.transfer_code,
                    amount,
                    status: response.data.data.status
                };
            }
            
            return {
                success: false,
                error: response.data.message
            };
        } catch (error) {
            logger.error('Withdrawal error:', error);
            return {
                success: false,
                error: error.response?.data?.message || error.message
            };
        }
    }

    /**
     * Handle Paystack webhook
     * @param {Object} event - Webhook event
     * @returns {Promise<Object>} Webhook result
     */
    async handleWebhook(event) {
        try {
            const eventData = event.data;
            
            switch (event.event) {
                case 'charge.success':
                    await this.handleChargeSuccess(eventData);
                    break;
                    
                case 'subscription.create.success':
                    await this.handleSubscriptionSuccess(eventData);
                    break;
                    
                case 'subscription.disable.success':
                    await this.handleSubscriptionDisable(eventData);
                    break;
                    
                case 'transfer.success':
                    await this.handleTransferSuccess(eventData);
                    break;
                    
                case 'transfer.failed':
                    await this.handleTransferFailed(eventData);
                    break;
                    
                default:
                    logger.info(`Unhandled Paystack event: ${event.event}`);
            }
            
            return { received: true };
        } catch (error) {
            logger.error('Paystack webhook error:', error);
            throw error;
        }
    }

    /**
     * Handle charge success
     */
    async handleChargeSuccess(eventData) {
        const userId = eventData.metadata?.user_id;
        const amount = eventData.amount / 100;
        
        if (userId) {
            await User.findByIdAndUpdate(userId, {
                $inc: { 'metadata.balance': amount }
            });
            
            logger.info(`Paystack charge success for user ${userId}: ${amount} NGN`);
        }
    }

    /**
     * Handle subscription success
     */
    async handleSubscriptionSuccess(eventData) {
        const subscriptionCode = eventData.subscription_code;
        const customerCode = eventData.customer.customer_code;
        
        await Subscription.findOneAndUpdate(
            { paystackSubscriptionCode: subscriptionCode },
            {
                status: 'active',
                lastPaidAt: new Date(),
                nextBillingDate: new Date(eventData.next_payment_date)
            }
        );
        
        logger.info(`Paystack subscription success: ${subscriptionCode}`);
    }

    /**
     * Handle subscription disable
     */
    async handleSubscriptionDisable(eventData) {
        const subscriptionCode = eventData.subscription_code;
        
        await Subscription.findOneAndUpdate(
            { paystackSubscriptionCode: subscriptionCode },
            {
                status: 'cancelled',
                cancelledAt: new Date()
            }
        );
        
        logger.info(`Paystack subscription disabled: ${subscriptionCode}`);
    }

    /**
     * Handle transfer success
     */
    async handleTransferSuccess(eventData) {
        logger.info(`Transfer successful: ${eventData.transfer_code}`);
    }

    /**
     * Handle transfer failed
     */
    async handleTransferFailed(eventData) {
        logger.error(`Transfer failed: ${eventData.transfer_code}`, eventData);
    }
}

module.exports = { PaystackService };