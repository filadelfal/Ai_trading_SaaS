import React, { useState } from 'react';
import {
    Container,
    Paper,
    Typography,
    Box,
    Button,
    Card,
    CardContent,
    CardActions,
    Grid,
    Chip,
    Switch,
    FormControlLabel,
    List,
    ListItem,
    ListItemIcon,
    ListItemText,
    Divider,
    Snackbar,
    Alert
} from '@mui/material';
import { Check, Close, Star, Rocket, Business, TrendingUp, SupportAgent, Speed, Security } from '@mui/icons-material';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';

const Pricing = () => {
    const { isAuthenticated } = useAuth();
    const navigate = useNavigate();
    const [isAnnual, setIsAnnual] = useState(false);
    const [loading, setLoading] = useState(false);
    const [notification, setNotification] = useState({ open: false, message: '', severity: 'info' });

    const plans = {
        free: {
            name: 'Free',
            icon: <TrendingUp />,
            monthlyPrice: 0,
            annualPrice: 0,
            features: [
                '50 Trades per month',
                '$1,000 max position size',
                'Basic AI signals',
                'Manual trading only',
                'Email support (48h response)',
                'Basic charting tools'
            ],
            notIncluded: [
                'API access',
                'Priority support',
                'Advanced AI signals',
                'Risk management tools',
                'Backtesting',
                'Custom indicators'
            ],
            color: '#888'
        },
        pro: {
            name: 'Pro',
            icon: <Rocket />,
            monthlyPrice: 49,
            annualPrice: 499,
            popular: true,
            features: [
                '500 Trades per month',
                '$50,000 max position size',
                'Advanced AI signals',
                'API access',
                'Auto-trading',
                'Risk management tools',
                'Backtesting (10/year)',
                'Priority email support (24h)',
                'Advanced charting'
            ],
            notIncluded: [
                'Priority phone support',
                'Custom indicators',
                'Dedicated account manager'
            ],
            color: '#2196f3'
        },
        enterprise: {
            name: 'Enterprise',
            icon: <Business />,
            monthlyPrice: 299,
            annualPrice: 2990,
            features: [
                'Unlimited trades',
                '$1,000,000+ position size',
                'Institutional AI signals',
                'Full API access',
                'Advanced auto-trading',
                'Complete risk management',
                'Unlimited backtesting',
                'Custom indicators',
                'Priority 24/7 phone support',
                'Dedicated account manager',
                'SLA guarantee'
            ],
            notIncluded: [],
            color: '#4caf50'
        }
    };

    const handleSubscribe = async (plan) => {
        if (!isAuthenticated) {
            navigate('/register');
            return;
        }

        setLoading(true);
        try {
            const response = await axios.post('/api/payments/create-checkout', {
                plan: plan.name.toLowerCase(),
                paymentMethod: 'stripe',
                interval: isAnnual ? 'year' : 'month',
                successUrl: `${window.location.origin}/dashboard`,
                cancelUrl: `${window.location.origin}/pricing`
            });

            if (response.data.url) {
                window.location.href = response.data.url;
            }
        } catch (error) {
            setNotification({
                open: true,
                message: error.response?.data?.error || 'Failed to initiate checkout',
                severity: 'error'
            });
        } finally {
            setLoading(false);
        }
    };

    const getPrice = (plan) => {
        if (plan.name === 'free') return 'Free';
        const price = isAnnual ? plan.annualPrice : plan.monthlyPrice;
        const period = isAnnual ? '/year' : '/month';
        return `$${price}${period}`;
    };

    const getAnnualSavings = (plan) => {
        if (plan.name === 'free') return null;
        const monthlyTotal = plan.monthlyPrice * 12;
        const savings = monthlyTotal - plan.annualPrice;
        const percent = (savings / monthlyTotal) * 100;
        return `${Math.round(percent)}% savings`;
    };

    return (
        <Container maxWidth="xl" sx={{ py: 8 }}>
            {/* Header */}
            <motion.div
                initial={{ y: -20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.5 }}
            >
                <Box textAlign="center" mb={6}>
                    <Typography variant="h3" gutterBottom sx={{ fontWeight: 'bold' }}>
                        Simple, Transparent Pricing
                    </Typography>
                    <Typography variant="h6" sx={{ color: '#888', mb: 4 }}>
                        Choose the plan that fits your trading needs
                    </Typography>

                    <Box display="flex" justifyContent="center" alignItems="center" gap={2}>
                        <Typography variant="body1">Monthly</Typography>
                        <FormControlLabel
                            control={
                                <Switch
                                    checked={isAnnual}
                                    onChange={(e) => setIsAnnual(e.target.checked)}
                                    color="primary"
                                />
                            }
                            label=""
                        />
                        <Typography variant="body1">
                            Annually
                            <Chip
                                label="Save 20%"
                                size="small"
                                sx={{ ml: 1, bgcolor: '#4caf50', color: '#fff' }}
                            />
                        </Typography>
                    </Box>
                </Box>
            </motion.div>

            {/* Pricing Cards */}
            <Grid container spacing={4} justifyContent="center">
                {Object.entries(plans).map(([key, plan], index) => (
                    <Grid item xs={12} md={4} key={key}>
                        <motion.div
                            initial={{ y: 50, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            transition={{ delay: index * 0.1, duration: 0.5 }}
                        >
                            <Card
                                sx={{
                                    height: '100%',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    position: 'relative',
                                    bgcolor: '#1a1a1a',
                                    borderRadius: 3,
                                    transition: 'transform 0.3s ease',
                                    '&:hover': {
                                        transform: 'translateY(-10px)',
                                        boxShadow: 10
                                    },
                                    ...(plan.popular && {
                                        border: `2px solid ${plan.color}`,
                                        transform: 'scale(1.05)',
                                        '&:hover': {
                                            transform: 'scale(1.05) translateY(-10px)'
                                        }
                                    })
                                }}
                            >
                                {plan.popular && (
                                    <Chip
                                        label="Most Popular"
                                        sx={{
                                            position: 'absolute',
                                            top: -12,
                                            right: 20,
                                            bgcolor: plan.color,
                                            color: '#fff',
                                            fontWeight: 'bold'
                                        }}
                                    />
                                )}

                                <CardContent sx={{ flexGrow: 1, p: 4 }}>
                                    <Box display="flex" alignItems="center" gap={1} mb={2}>
                                        {plan.icon}
                                        <Typography variant="h5" fontWeight="bold">
                                            {plan.name}
                                        </Typography>
                                    </Box>

                                    <Box mb={3}>
                                        <Typography variant="h3" fontWeight="bold">
                                            {getPrice(plan)}
                                        </Typography>
                                        {isAnnual && plan.name !== 'free' && (
                                            <Chip
                                                label={getAnnualSavings(plan)}
                                                size="small"
                                                sx={{ mt: 1, bgcolor: '#4caf50', color: '#fff' }}
                                            />
                                        )}
                                    </Box>

                                    <Divider sx={{ my: 2 }} />

                                    <List dense>
                                        {plan.features.map((feature, idx) => (
                                            <ListItem key={idx} sx={{ px: 0 }}>
                                                <ListItemIcon sx={{ minWidth: 30 }}>
                                                    <Check sx={{ color: '#4caf50', fontSize: 18 }} />
                                                </ListItemIcon>
                                                <ListItemText primary={feature} />
                                            </ListItem>
                                        ))}
                                        {plan.notIncluded.map((feature, idx) => (
                                            <ListItem key={idx} sx={{ px: 0, opacity: 0.5 }}>
                                                <ListItemIcon sx={{ minWidth: 30 }}>
                                                    <Close sx={{ color: '#888', fontSize: 18 }} />
                                                </ListItemIcon>
                                                <ListItemText primary={feature} />
                                            </ListItem>
                                        ))}
                                    </List>
                                </CardContent>

                                <CardActions sx={{ p: 4, pt: 0 }}>
                                    <Button
                                        fullWidth
                                        variant={plan.name === 'free' ? 'outlined' : 'contained'}
                                        size="large"
                                        onClick={() => handleSubscribe(plan)}
                                        disabled={loading}
                                        sx={{
                                            ...(plan.name !== 'free' && {
                                                bgcolor: plan.color,
                                                '&:hover': { bgcolor: plan.color, opacity: 0.9 }
                                            })
                                        }}
                                    >
                                        {plan.name === 'free' ? 'Get Started' : 'Subscribe Now'}
                                    </Button>
                                </CardActions>
                            </Card>
                        </motion.div>
                    </Grid>
                ))}
            </Grid>

            {/* Feature Comparison Table */}
            <Paper sx={{ mt: 8, p: 4, bgcolor: '#1a1a1a', borderRadius: 3 }}>
                <Typography variant="h5" gutterBottom textAlign="center" mb={4}>
                    Detailed Feature Comparison
                </Typography>
                
                <Box overflow="auto">
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                            <tr>
                                <th style={{ textAlign: 'left', padding: '12px' }}>Feature</th>
                                <th style={{ textAlign: 'center', padding: '12px' }}>Free</th>
                                <th style={{ textAlign: 'center', padding: '12px' }}>Pro</th>
                                <th style={{ textAlign: 'center', padding: '12px' }}>Enterprise</th>
                            </tr>
                        </thead>
                        <tbody>
                            {[
                                { name: 'Monthly Trades', free: '50', pro: '500', enterprise: 'Unlimited' },
                                { name: 'Max Position Size', free: '$1,000', pro: '$50,000', enterprise: '$1,000,000+' },
                                { name: 'AI Signal Accuracy', free: 'Basic', pro: 'Advanced', enterprise: 'Institutional' },
                                { name: 'API Access', free: '❌', pro: '✅', enterprise: '✅' },
                                { name: 'Auto-Trading', free: '❌', pro: '✅', enterprise: '✅' },
                                { name: 'Risk Management', free: '❌', pro: '✅', enterprise: '✅' },
                                { name: 'Backtesting', free: '❌', pro: '10/year', enterprise: 'Unlimited' },
                                { name: 'Custom Indicators', free: '❌', pro: '❌', enterprise: '✅' },
                                { name: 'Support Response', free: '48h', pro: '24h', enterprise: '1h (24/7)' },
                                { name: 'Dedicated Manager', free: '❌', pro: '❌', enterprise: '✅' },
                                { name: 'SLA Guarantee', free: '❌', pro: '❌', enterprise: '99.99%' }
                            ].map((feature, idx) => (
                                <tr key={idx} style={{ borderBottom: '1px solid #333' }}>
                                    <td style={{ padding: '12px', fontWeight: 'bold' }}>{feature.name}</td>
                                    <td style={{ textAlign: 'center', padding: '12px' }}>{feature.free}</td>
                                    <td style={{ textAlign: 'center', padding: '12px' }}>{feature.pro}</td>
                                    <td style={{ textAlign: 'center', padding: '12px' }}>{feature.enterprise}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Box>
            </Paper>

            {/* FAQ Section */}
            <Box mt={8}>
                <Typography variant="h5" gutterBottom textAlign="center" mb={4}>
                    Frequently Asked Questions
                </Typography>
                <Grid container spacing={3}>
                    {[
                        {
                            q: "Can I switch plans later?",
                            a: "Yes, you can upgrade or downgrade your plan at any time. Changes take effect immediately."
                        },
                        {
                            q: "Is there a free trial?",
                            a: "Pro plan includes a 14-day free trial. No credit card required."
                        },
                        {
                            q: "What payment methods do you accept?",
                            a: "We accept credit cards (Visa, Mastercard, Amex), PayPal, and cryptocurrency."
                        },
                        {
                            q: "Can I cancel anytime?",
                            a: "Yes, you can cancel your subscription at any time. No cancellation fees."
                        },
                        {
                            q: "Is my data secure?",
                            a: "Yes, we use bank-level encryption and never share your data with third parties."
                        },
                        {
                            q: "Do you offer refunds?",
                            a: "We offer a 30-day money-back guarantee for all paid plans."
                        }
                    ].map((faq, idx) => (
                        <Grid item xs={12} md={6} key={idx}>
                            <Paper sx={{ p: 3, bgcolor: '#1a1a1a', borderRadius: 2 }}>
                                <Typography variant="h6" gutterBottom fontWeight="bold">
                                    {faq.q}
                                </Typography>
                                <Typography variant="body2" sx={{ color: '#888' }}>
                                    {faq.a}
                                </Typography>
                            </Paper>
                        </Grid>
                    ))}
                </Grid>
            </Box>

            {/* CTA Section */}
            <Box
                sx={{
                    mt: 8,
                    p: 6,
                    borderRadius: 3,
                    textAlign: 'center',
                    background: 'linear-gradient(135deg, #4caf50 0%, #2196f3 100%)'
                }}
            >
                <Typography variant="h4" gutterBottom sx={{ color: '#fff', fontWeight: 'bold' }}>
                    Ready to Start Trading Smarter?
                </Typography>
                <Typography variant="body1" sx={{ color: '#fff', mb: 3, opacity: 0.9 }}>
                    Join thousands of traders already using AI to maximize their profits
                </Typography>
                <Button
                    variant="contained"
                    size="large"
                    onClick={() => handleSubscribe(plans.pro)}
                    sx={{
                        bgcolor: '#fff',
                        color: '#4caf50',
                        '&:hover': { bgcolor: '#f5f5f5' },
                        px: 4,
                        py: 1.5,
                        fontSize: '1.1rem'
                    }}
                >
                    Start Your Free Trial
                </Button>
                <Typography variant="caption" sx={{ display: 'block', mt: 2, color: '#fff', opacity: 0.8 }}>
                    No credit card required • 14-day free trial
                </Typography>
            </Box>

            <Snackbar
                open={notification.open}
                autoHideDuration={6000}
                onClose={() => setNotification({ ...notification, open: false })}
            >
                <Alert severity={notification.severity} onClose={() => setNotification({ ...notification, open: false })}>
                    {notification.message}
                </Alert>
            </Snackbar>
        </Container>
    );
};

export default Pricing;