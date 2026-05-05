/**
 * Main Trading Dashboard
 * Real-time trading interface with live charts and order management
 */
import React, { useState, useEffect, useCallback } from 'react';
import {
    Box,
    Grid,
    Paper,
    Typography,
    Button,
    IconButton,
    Drawer,
    AppBar,
    Toolbar,
    Avatar,
    Menu,
    MenuItem,
    Badge,
    Chip,
    LinearProgress,
    Alert,
    Snackbar,
    Tabs,
    Tab,
    TextField,
    Select,
    FormControl,
    InputLabel,
    Switch,
    FormControlLabel,
    Divider,
    Tooltip,
    Card,
    CardContent,
    CircularProgress
} from '@mui/material';
import {
    TrendingUp,
    TrendingDown,
    AccountBalance,
    Speed,
    Notifications,
    Settings,
    Refresh,
    PlayArrow,
    Pause,
    Timeline,
    ShowChart,
    Assessment,
    Menu as MenuIcon,
    Close as CloseIcon,
    Warning,
    CheckCircle,
    Error as ErrorIcon
} from '@mui/icons-material';
import { LineChart, Line, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery, useQueryClient, useMutation } from 'react-query';
import { useWebSocket } from '../hooks/useWebSocket';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatNumber, formatPercentage } from '../utils/formatters';
import toast from 'react-hot-toast';
import axios from 'axios';

const API_URL = process.env.REACT_APP_API_URL;

// Custom components
const StatCard = ({ title, value, change, icon, color, loading }) => (
    <motion.div whileHover={{ scale: 1.02 }} transition={{ duration: 0.2 }}>
        <Card sx={{ bgcolor: '#1a1a1a', color: '#fff', height: '100%' }}>
            <CardContent>
                <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
                    <Typography variant="body2" sx={{ color: '#888' }}>
                        {title}
                    </Typography>
                    <Avatar sx={{ bgcolor: `${color}20`, color: color }}>
                        {icon}
                    </Avatar>
                </Box>
                {loading ? (
                    <CircularProgress size={24} />
                ) : (
                    <>
                        <Typography variant="h4" gutterBottom>
                            {value}
                        </Typography>
                        {change && (
                            <Chip
                                label={`${change >= 0 ? '+' : ''}${change}%`}
                                size="small"
                                sx={{
                                    bgcolor: change >= 0 ? '#4caf5020' : '#f4433620',
                                    color: change >= 0 ? '#4caf50' : '#f44336',
                                    fontWeight: 'bold'
                                }}
                            />
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    </motion.div>
);

const SignalCard = ({ signal, onTrade }) => {
    const getSignalColor = () => {
        switch (signal?.signal) {
            case 'BUY': return '#4caf50';
            case 'SELL': return '#f44336';
            default: return '#ff9800';
        }
    };

    return (
        <Paper sx={{ p: 3, bgcolor: '#1a1a1a', color: '#fff', textAlign: 'center' }}>
            <Typography variant="body2" sx={{ color: '#888', mb: 1 }}>
                AI Trading Signal
            </Typography>
            <AnimatePresence>
                <motion.div
                    key={signal?.signal}
                    initial={{ scale: 0, rotate: -180 }}
                    animate={{ scale: 1, rotate: 0 }}
                    exit={{ scale: 0, rotate: 180 }}
                    transition={{ duration: 0.5 }}
                >
                    <Typography
                        variant="h2"
                        sx={{
                            color: getSignalColor(),
                            fontWeight: 'bold',
                            mb: 2
                        }}
                    >
                        {signal?.signal || 'HOLD'}
                    </Typography>
                </motion.div>
            </AnimatePresence>
            
            <LinearProgress
                variant="determinate"
                value={(signal?.confidence || 0) * 100}
                sx={{
                    height: 8,
                    borderRadius: 4,
                    mb: 2,
                    bgcolor: '#333',
                    '& .MuiLinearProgress-bar': {
                        bgcolor: getSignalColor()
                    }
                }}
            />
            
            <Typography variant="body2" sx={{ color: '#888', mb: 3 }}>
                Confidence: {((signal?.confidence || 0) * 100).toFixed(1)}%
            </Typography>
            
            <Grid container spacing={2}>
                <Grid item xs={6}>
                    <Button
                        fullWidth
                        variant="contained"
                        sx={{ bgcolor: '#4caf50', '&:hover': { bgcolor: '#45a049' } }}
                        onClick={() => onTrade('BUY')}
                        disabled={!signal}
                    >
                        BUY
                    </Button>
                </Grid>
                <Grid item xs={6}>
                    <Button
                        fullWidth
                        variant="contained"
                        sx={{ bgcolor: '#f44336', '&:hover': { bgcolor: '#da190b' } }}
                        onClick={() => onTrade('SELL')}
                        disabled={!signal}
                    >
                        SELL
                    </Button>
                </Grid>
            </Grid>
        </Paper>
    );
};

const OrderForm = ({ symbol, onClose, onExecute }) => {
    const [order, setOrder] = useState({
        action: 'BUY',
        quantity: 100,
        orderType: 'MARKET',
        stopLoss: '',
        takeProfit: '',
        leverage: 1
    });
    
    const handleSubmit = async () => {
        try {
            await onExecute(order);
            onClose();
        } catch (error) {
            toast.error(error.response?.data?.error || 'Order failed');
        }
    };
    
    return (
        <Box sx={{ width: 400, p: 3 }}>
            <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
                <Typography variant="h6">Place Order - {symbol}</Typography>
                <IconButton onClick={onClose}>
                    <CloseIcon />
                </IconButton>
            </Box>
            
            <FormControl fullWidth sx={{ mb: 2 }}>
                <InputLabel>Action</InputLabel>
                <Select
                    value={order.action}
                    onChange={(e) => setOrder({ ...order, action: e.target.value })}
                    label="Action"
                >
                    <MenuItem value="BUY">BUY</MenuItem>
                    <MenuItem value="SELL">SELL</MenuItem>
                </Select>
            </FormControl>
            
            <TextField
                fullWidth
                label="Quantity"
                type="number"
                value={order.quantity}
                onChange={(e) => setOrder({ ...order, quantity: parseFloat(e.target.value) })}
                sx={{ mb: 2 }}
            />
            
            <FormControl fullWidth sx={{ mb: 2 }}>
                <InputLabel>Order Type</InputLabel>
                <Select
                    value={order.orderType}
                    onChange={(e) => setOrder({ ...order, orderType: e.target.value })}
                    label="Order Type"
                >
                    <MenuItem value="MARKET">Market</MenuItem>
                    <MenuItem value="LIMIT">Limit</MenuItem>
                    <MenuItem value="STOP">Stop</MenuItem>
                </Select>
            </FormControl>
            
            <TextField
                fullWidth
                label="Stop Loss (optional)"
                type="number"
                value={order.stopLoss}
                onChange={(e) => setOrder({ ...order, stopLoss: parseFloat(e.target.value) })}
                sx={{ mb: 2 }}
            />
            
            <TextField
                fullWidth
                label="Take Profit (optional)"
                type="number"
                value={order.takeProfit}
                onChange={(e) => setOrder({ ...order, takeProfit: parseFloat(e.target.value) })}
                sx={{ mb: 2 }}
            />
            
            <TextField
                fullWidth
                label="Leverage"
                type="number"
                value={order.leverage}
                onChange={(e) => setOrder({ ...order, leverage: parseInt(e.target.value) })}
                sx={{ mb: 3 }}
                inputProps={{ min: 1, max: 100 }}
            />
            
            <Button
                fullWidth
                variant="contained"
                color={order.action === 'BUY' ? 'success' : 'error'}
                onClick={handleSubmit}
                size="large"
            >
                {order.action} {symbol}
            </Button>
        </Box>
    );
};

const PositionsTable = ({ positions, onClosePosition }) => {
    return (
        <Paper sx={{ bgcolor: '#1a1a1a', color: '#fff', overflow: 'auto' }}>
            <Box sx={{ p: 2 }}>
                <Typography variant="h6">Open Positions</Typography>
            </Box>
            <Box sx={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                        <tr style={{ borderBottom: '1px solid #333', textAlign: 'left' }}>
                            <th style={{ padding: '12px' }}>Symbol</th>
                            <th style={{ padding: '12px' }}>Action</th>
                            <th style={{ padding: '12px' }}>Quantity</th>
                            <th style={{ padding: '12px' }}>Entry</th>
                            <th style={{ padding: '12px' }}>Current</th>
                            <th style={{ padding: '12px' }}>PnL</th>
                            <th style={{ padding: '12px' }}>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {positions?.map((position, idx) => (
                            <motion.tr
                                key={idx}
                                initial={{ opacity: 0, x: -20 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ delay: idx * 0.05 }}
                                style={{ borderBottom: '1px solid #333' }}
                            >
                                <td style={{ padding: '12px' }}>{position.symbol}</td>
                                <td style={{ padding: '12px' }}>
                                    <Chip
                                        label={position.action}
                                        size="small"
                                        sx={{
                                            bgcolor: position.action === 'BUY' ? '#4caf5020' : '#f4433620',
                                            color: position.action === 'BUY' ? '#4caf50' : '#f44336'
                                        }}
                                    />
                                </td>
                                <td style={{ padding: '12px' }}>{position.quantity}</td>
                                <td style={{ padding: '12px' }}>{formatCurrency(position.entryPrice)}</td>
                                <td style={{ padding: '12px' }}>{formatCurrency(position.currentPrice)}</td>
                                <td style={{ padding: '12px' }}>
                                    <Typography sx={{ color: position.pnl >= 0 ? '#4caf50' : '#f44336' }}>
                                        {formatCurrency(position.pnl)}
                                        <Typography component="span" variant="caption" sx={{ ml: 0.5 }}>
                                            ({formatPercentage(position.pnlPercent)})
                                        </Typography>
                                    </Typography>
                                </td>
                                <td style={{ padding: '12px' }}>
                                    <Button
                                        size="small"
                                        variant="outlined"
                                        color="error"
                                        onClick={() => onClosePosition(position.orderId)}
                                    >
                                        Close
                                    </Button>
                                </td>
                            </motion.tr>
                        ))}
                        {(!positions || positions.length === 0) && (
                            <tr>
                                <td colSpan={7} style={{ padding: '40px', textAlign: 'center', color: '#888' }}>
                                    No open positions
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </Box>
        </Paper>
    );
};

const MainDashboard = () => {
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const [selectedSymbol, setSelectedSymbol] = useState('BTCUSDT');
    const [orderDrawerOpen, setOrderDrawerOpen] = useState(false);
    const [tradingActive, setTradingActive] = useState(false);
    const [notification, setNotification] = useState({ open: false, message: '', severity: 'info' });
    
    // WebSocket connection
    const { subscribe, sendMessage, lastMessage } = useWebSocket();
    
    // Fetch portfolio data
    const { data: portfolio, isLoading: portfolioLoading, refetch: refetchPortfolio } = useQuery(
        'portfolio',
        async () => {
            const response = await axios.get(`${API_URL}/users/balance`, {
                headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
            });
            return response.data;
        },
        { refetchInterval: 30000 }
    );
    
    // Fetch positions
    const { data: positions, refetch: refetchPositions } = useQuery(
        'positions',
        async () => {
            const response = await axios.get(`${API_URL}/trades/positions`, {
                headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
            });
            return response.data.positions;
        },
        { refetchInterval: 10000 }
    );
    
    // Fetch AI signal
    const { data: signal, refetch: refetchSignal } = useQuery(
        ['signal', selectedSymbol],
        async () => {
            const response = await axios.get(`${API_URL}/ai/signal/${selectedSymbol}`);
            return response.data;
        },
        { refetchInterval: 5000 }
    );
    
    // Execute trade mutation
    const executeTradeMutation = useMutation(
        async (orderData) => {
            const response = await axios.post(`${API_URL}/trades/execute`, orderData, {
                headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
            });
            return response.data;
        },
        {
            onSuccess: () => {
                toast.success('Trade executed successfully');
                refetchPositions();
                refetchPortfolio();
                setOrderDrawerOpen(false);
            },
            onError: (error) => {
                toast.error(error.response?.data?.error || 'Trade failed');
            }
        }
    );
    
    // Close position mutation
    const closePositionMutation = useMutation(
        async (orderId) => {
            const response = await axios.post(`${API_URL}/trades/close/${orderId}`, {}, {
                headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
            });
            return response.data;
        },
        {
            onSuccess: () => {
                toast.success('Position closed');
                refetchPositions();
                refetchPortfolio();
            },
            onError: (error) => {
                toast.error(error.response?.data?.error || 'Failed to close position');
            }
        }
    );
    
    // Toggle auto trading
    const toggleTrading = async () => {
        const newState = !tradingActive;
        try {
            await axios.post(`${API_URL}/trading/${newState ? 'start' : 'stop'}`, {}, {
                headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
            });
            setTradingActive(newState);
            toast.success(`Auto trading ${newState ? 'activated' : 'deactivated'}`);
        } catch (error) {
            toast.error('Failed to toggle auto trading');
        }
    };
    
    // Subscribe to WebSocket events
    useEffect(() => {
        subscribe(['price', 'trades', 'signals']);
        
        const handleMessage = (message) => {
            if (message.type === 'trade_executed') {
                toast.success(`${message.action} ${message.symbol} at ${formatCurrency(message.price)}`);
                refetchPositions();
                refetchPortfolio();
            }
            
            if (message.type === 'signal_update' && message.symbol === selectedSymbol) {
                refetchSignal();
            }
        };
        
        // WebSocket message handler would be implemented here
    }, [subscribe, selectedSymbol, refetchPositions, refetchPortfolio, refetchSignal]);
    
    // Sample chart data
    const chartData = [
        { time: '00:00', price: 50000, volume: 1000 },
        { time: '01:00', price: 50200, volume: 1200 },
        { time: '02:00', price: 49800, volume: 900 },
        { time: '03:00', price: 50500, volume: 1500 },
        { time: '04:00', price: 51000, volume: 1800 },
        { time: '05:00', price: 50800, volume: 1400 }
    ];
    
    return (
        <Box sx={{ bgcolor: '#0a0a0a', minHeight: '100vh', p: 3 }}>
            {/* Header */}
            <AppBar position="static" sx={{ bgcolor: '#1a1a1a', mb: 3, borderRadius: 2 }}>
                <Toolbar>
                    <Typography variant="h6" sx={{ flexGrow: 1, fontWeight: 'bold' }}>
                        AI Trading Dashboard
                    </Typography>
                    
                    <FormControl sx={{ minWidth: 120, mr: 2 }}>
                        <Select
                            value={selectedSymbol}
                            onChange={(e) => setSelectedSymbol(e.target.value)}
                            sx={{ color: '#fff', '& .MuiOutlinedInput-notchedOutline': { borderColor: '#333' } }}
                        >
                            <MenuItem value="BTCUSDT">BTC/USDT</MenuItem>
                            <MenuItem value="ETHUSDT">ETH/USDT</MenuItem>
                            <MenuItem value="EURUSD">EUR/USD</MenuItem>
                            <MenuItem value="XAUUSD">XAU/USD</MenuItem>
                        </Select>
                    </FormControl>
                    
                    <Button
                        variant={tradingActive ? "contained" : "outlined"}
                        color={tradingActive ? "error" : "success"}
                        startIcon={tradingActive ? <Pause /> : <PlayArrow />}
                        onClick={toggleTrading}
                        sx={{ mr: 2 }}
                    >
                        {tradingActive ? 'Stop Trading' : 'Start Trading'}
                    </Button>
                    
                    <Button
                        variant="contained"
                        onClick={() => setOrderDrawerOpen(true)}
                    >
                        New Order
                    </Button>
                </Toolbar>
            </AppBar>
            
            {/* Stats Grid */}
            <Grid container spacing={3} mb={4}>
                <Grid item xs={12} sm={6} md={3}>
                    <StatCard
                        title="Balance"
                        value={formatCurrency(portfolio?.balance || 0)}
                        change={portfolio?.dailyChange}
                        icon={<AccountBalance />}
                        color="#2196f3"
                        loading={portfolioLoading}
                    />
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                    <StatCard
                        title="Equity"
                        value={formatCurrency(portfolio?.equity || 0)}
                        change={portfolio?.equityChange}
                        icon={<TrendingUp />}
                        color="#4caf50"
                        loading={portfolioLoading}
                    />
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                    <StatCard
                        title="Today's P&L"
                        value={formatCurrency(portfolio?.todayPnL || 0)}
                        change={portfolio?.todayPnLPercent}
                        icon={<Assessment />}
                        color={portfolio?.todayPnL >= 0 ? '#4caf50' : '#f44336'}
                        loading={portfolioLoading}
                    />
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                    <StatCard
                        title="Win Rate"
                        value={`${portfolio?.winRate || 0}%`}
                        icon={<Speed />}
                        color="#ff9800"
                        loading={portfolioLoading}
                    />
                </Grid>
            </Grid>
            
            {/* Main Content */}
            <Grid container spacing={3}>
                {/* Chart */}
                <Grid item xs={12} md={8}>
                    <Paper sx={{ p: 2, bgcolor: '#1a1a1a', height: 400 }}>
                        <Typography variant="h6" gutterBottom>
                            {selectedSymbol} - Price Chart
                        </Typography>
                        <ResponsiveContainer width="100%" height="90%">
                            <AreaChart data={chartData}>
                                <defs>
                                    <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#2196f3" stopOpacity={0.8}/>
                                        <stop offset="95%" stopColor="#2196f3" stopOpacity={0}/>
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="#333" />
                                <XAxis dataKey="time" stroke="#888" />
                                <YAxis stroke="#888" domain={['auto', 'auto']} />
                                <RechartsTooltip
                                    contentStyle={{ bgcolor: '#1a1a1a', border: 'none' }}
                                    formatter={(value) => formatCurrency(value)}
                                />
                                <Area type="monotone" dataKey="price" stroke="#2196f3" fillOpacity={1} fill="url(#colorPrice)" />
                            </AreaChart>
                        </ResponsiveContainer>
                    </Paper>
                </Grid>
                
                {/* AI Signal */}
                <Grid item xs={12} md={4}>
                    <SignalCard signal={signal} onTrade={() => setOrderDrawerOpen(true)} />
                </Grid>
                
                {/* Positions Table */}
                <Grid item xs={12}>
                    <PositionsTable
                        positions={positions}
                        onClosePosition={(orderId) => closePositionMutation.mutate(orderId)}
                    />
                </Grid>
            </Grid>
            
            {/* Order Drawer */}
            <Drawer
                anchor="right"
                open={orderDrawerOpen}
                onClose={() => setOrderDrawerOpen(false)}
            >
                <OrderForm
                    symbol={selectedSymbol}
                    onClose={() => setOrderDrawerOpen(false)}
                    onExecute={(order) => executeTradeMutation.mutate(order)}
                />
            </Drawer>
            
            {/* Notifications */}
            <Snackbar
                open={notification.open}
                autoHideDuration={6000}
                onClose={() => setNotification({ ...notification, open: false })}
            >
                <Alert severity={notification.severity} onClose={() => setNotification({ ...notification, open: false })}>
                    {notification.message}
                </Alert>
            </Snackbar>
        </Box>
    );
};

export default MainDashboard;