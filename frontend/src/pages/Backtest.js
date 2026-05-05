import React, { useState } from 'react';
import {
    Container,
    Paper,
    Typography,
    Box,
    TextField,
    Button,
    Grid,
    Card,
    CardContent,
    LinearProgress,
    Alert,
    Chip,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    IconButton,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions
} from '@mui/material';
import { PlayArrow, TrendingUp, TrendingDown, ShowChart, Assessment, Timeline } from '@mui/icons-material';
import { LineChart, Line, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { motion } from 'framer-motion';
import { useMutation, useQuery } from 'react-query';
import axios from 'axios';
import { formatCurrency, formatPercentage } from '../utils/formatters';

const Backtest = () => {
    const [params, setParams] = useState({
        symbol: 'BTCUSDT',
        startDate: '2023-01-01',
        endDate: '2023-12-31',
        initialCapital: 10000,
        riskPerTrade: 0.02,
        maxConcurrentTrades: 3,
        strategy: 'ai_optimized'
    });
    const [backtestId, setBacktestId] = useState(null);
    const [results, setResults] = useState(null);
    const [openDetails, setOpenDetails] = useState(false);
    const [selectedTrade, setSelectedTrade] = useState(null);

    // Run backtest mutation
    const backtestMutation = useMutation(
        async (data) => {
            const response = await axios.post('/api/backtest/run', data);
            return response.data;
        },
        {
            onSuccess: (data) => {
                setBacktestId(data.backtestId);
                pollStatus(data.backtestId);
            }
        }
    );

    // Poll backtest status
    const pollStatus = async (id) => {
        const interval = setInterval(async () => {
            const response = await axios.get(`/api/backtest/${id}/status`);
            if (response.data.status === 'completed') {
                setResults(response.data.results);
                clearInterval(interval);
            } else if (response.data.status === 'failed') {
                clearInterval(interval);
                alert('Backtest failed: ' + response.data.error);
            }
        }, 2000);
    };

    const handleRunBacktest = () => {
        backtestMutation.mutate(params);
    };

    const getStrategyColor = (strategy) => {
        const colors = {
            ai_optimized: '#4caf50',
            smc_only: '#2196f3',
            rl_only: '#ff9800',
            deep_learning: '#9c27b0'
        };
        return colors[strategy] || '#888';
    };

    const chartData = results?.equityCurve?.map((value, index) => ({
        day: index + 1,
        equity: value,
        drawdown: results.drawdowns?.[index] || 0
    })) || [];

    return (
        <Container maxWidth="xl" sx={{ py: 4 }}>
            <motion.div
                initial={{ y: -20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.5 }}
            >
                <Typography variant="h4" gutterBottom sx={{ fontWeight: 'bold' }}>
                    Strategy Backtesting
                </Typography>
                <Typography variant="body2" sx={{ color: '#888', mb: 4 }}>
                    Test your trading strategies against historical data
                </Typography>
            </motion.div>

            <Grid container spacing={4}>
                {/* Input Form */}
                <Grid item xs={12} md={4}>
                    <Paper sx={{ p: 3, bgcolor: '#1a1a1a', borderRadius: 2 }}>
                        <Typography variant="h6" gutterBottom>Backtest Parameters</Typography>
                        
                        <TextField
                            fullWidth
                            label="Symbol"
                            value={params.symbol}
                            onChange={(e) => setParams({ ...params, symbol: e.target.value })}
                            sx={{ mb: 2 }}
                        />
                        
                        <TextField
                            fullWidth
                            type="date"
                            label="Start Date"
                            value={params.startDate}
                            onChange={(e) => setParams({ ...params, startDate: e.target.value })}
                            InputLabelProps={{ shrink: true }}
                            sx={{ mb: 2 }}
                        />
                        
                        <TextField
                            fullWidth
                            type="date"
                            label="End Date"
                            value={params.endDate}
                            onChange={(e) => setParams({ ...params, endDate: e.target.value })}
                            InputLabelProps={{ shrink: true }}
                            sx={{ mb: 2 }}
                        />
                        
                        <TextField
                            fullWidth
                            type="number"
                            label="Initial Capital ($)"
                            value={params.initialCapital}
                            onChange={(e) => setParams({ ...params, initialCapital: parseFloat(e.target.value) })}
                            sx={{ mb: 2 }}
                        />
                        
                        <TextField
                            fullWidth
                            type="number"
                            label="Risk Per Trade (%)"
                            value={params.riskPerTrade * 100}
                            onChange={(e) => setParams({ ...params, riskPerTrade: parseFloat(e.target.value) / 100 })}
                            InputProps={{ endAdornment: '%' }}
                            sx={{ mb: 2 }}
                        />
                        
                        <TextField
                            fullWidth
                            type="number"
                            label="Max Concurrent Trades"
                            value={params.maxConcurrentTrades}
                            onChange={(e) => setParams({ ...params, maxConcurrentTrades: parseInt(e.target.value) })}
                            sx={{ mb: 3 }}
                        />

                        <Button
                            fullWidth
                            variant="contained"
                            size="large"
                            onClick={handleRunBacktest}
                            disabled={backtestMutation.isLoading}
                            startIcon={<PlayArrow />}
                        >
                            {backtestMutation.isLoading ? 'Running Backtest...' : 'Run Backtest'}
                        </Button>
                    </Paper>
                </Grid>

                {/* Results */}
                <Grid item xs={12} md={8}>
                    {backtestMutation.isLoading && (
                        <Paper sx={{ p: 4, bgcolor: '#1a1a1a', borderRadius: 2, textAlign: 'center' }}>
                            <Typography variant="h6" gutterBottom>Running Backtest</Typography>
                            <LinearProgress />
                            <Typography variant="body2" sx={{ color: '#888', mt: 2 }}>
                                Analyzing {params.symbol} data from {params.startDate} to {params.endDate}
                            </Typography>
                        </Paper>
                    )}

                    {results && (
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ duration: 0.5 }}
                        >
                            {/* Summary Cards */}
                            <Grid container spacing={2} sx={{ mb: 3 }}>
                                <Grid item xs={6} sm={3}>
                                    <Card sx={{ bgcolor: '#1a1a1a' }}>
                                        <CardContent>
                                            <Typography variant="body2" sx={{ color: '#888' }}>Total Return</Typography>
                                            <Typography variant="h5" sx={{ color: results.totalReturn >= 0 ? '#4caf50' : '#f44336' }}>
                                                {formatPercentage(results.totalReturn)}
                                            </Typography>
                                        </CardContent>
                                    </Card>
                                </Grid>
                                <Grid item xs={6} sm={3}>
                                    <Card sx={{ bgcolor: '#1a1a1a' }}>
                                        <CardContent>
                                            <Typography variant="body2" sx={{ color: '#888' }}>Sharpe Ratio</Typography>
                                            <Typography variant="h5">{results.sharpeRatio?.toFixed(2) || 'N/A'}</Typography>
                                        </CardContent>
                                    </Card>
                                </Grid>
                                <Grid item xs={6} sm={3}>
                                    <Card sx={{ bgcolor: '#1a1a1a' }}>
                                        <CardContent>
                                            <Typography variant="body2" sx={{ color: '#888' }}>Max Drawdown</Typography>
                                            <Typography variant="h5" sx={{ color: '#f44336' }}>
                                                {formatPercentage(results.maxDrawdown)}
                                            </Typography>
                                        </CardContent>
                                    </Card>
                                </Grid>
                                <Grid item xs={6} sm={3}>
                                    <Card sx={{ bgcolor: '#1a1a1a' }}>
                                        <CardContent>
                                            <Typography variant="body2" sx={{ color: '#888' }}>Win Rate</Typography>
                                            <Typography variant="h5" sx={{ color: '#4caf50' }}>
                                                {formatPercentage(results.winRate)}
                                            </Typography>
                                        </CardContent>
                                    </Card>
                                </Grid>
                            </Grid>

                            {/* Equity Curve Chart */}
                            <Paper sx={{ p: 3, mb: 3, bgcolor: '#1a1a1a', borderRadius: 2 }}>
                                <Typography variant="h6" gutterBottom>Equity Curve</Typography>
                                <ResponsiveContainer width="100%" height={300}>
                                    <AreaChart data={chartData}>
                                        <defs>
                                            <linearGradient id="colorEquity" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#4caf50" stopOpacity={0.8}/>
                                                <stop offset="95%" stopColor="#4caf50" stopOpacity={0}/>
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" stroke="#333" />
                                        <XAxis dataKey="day" stroke="#888" />
                                        <YAxis stroke="#888" />
                                        <Tooltip contentStyle={{ bgcolor: '#1a1a1a', border: 'none' }} />
                                        <Legend />
                                        <Area type="monotone" dataKey="equity" stroke="#4caf50" fillOpacity={1} fill="url(#colorEquity)" />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </Paper>

                            {/* Statistics Table */}
                            <Paper sx={{ p: 3, mb: 3, bgcolor: '#1a1a1a', borderRadius: 2 }}>
                                <Typography variant="h6" gutterBottom>Detailed Statistics</Typography>
                                <Grid container spacing={2}>
                                    <Grid item xs={6} md={3}>
                                        <Typography variant="body2" sx={{ color: '#888' }}>Total Trades</Typography>
                                        <Typography variant="h6">{results.totalTrades}</Typography>
                                    </Grid>
                                    <Grid item xs={6} md={3}>
                                        <Typography variant="body2" sx={{ color: '#888' }}>Winning Trades</Typography>
                                        <Typography variant="h6" sx={{ color: '#4caf50' }}>{results.winningTrades}</Typography>
                                    </Grid>
                                    <Grid item xs={6} md={3}>
                                        <Typography variant="body2" sx={{ color: '#888' }}>Losing Trades</Typography>
                                        <Typography variant="h6" sx={{ color: '#f44336' }}>{results.losingTrades}</Typography>
                                    </Grid>
                                    <Grid item xs={6} md={3}>
                                        <Typography variant="body2" sx={{ color: '#888' }}>Profit Factor</Typography>
                                        <Typography variant="h6">{results.profitFactor?.toFixed(2) || 'N/A'}</Typography>
                                    </Grid>
                                    <Grid item xs={6} md={3}>
                                        <Typography variant="body2" sx={{ color: '#888' }}>Average Win</Typography>
                                        <Typography variant="body1" sx={{ color: '#4caf50' }}>{formatCurrency(results.avgWin)}</Typography>
                                    </Grid>
                                    <Grid item xs={6} md={3}>
                                        <Typography variant="body2" sx={{ color: '#888' }}>Average Loss</Typography>
                                        <Typography variant="body1" sx={{ color: '#f44336' }}>{formatCurrency(results.avgLoss)}</Typography>
                                    </Grid>
                                    <Grid item xs={6} md={3}>
                                        <Typography variant="body2" sx={{ color: '#888' }}>Largest Win</Typography>
                                        <Typography variant="body1" sx={{ color: '#4caf50' }}>{formatCurrency(results.largestWin)}</Typography>
                                    </Grid>
                                    <Grid item xs={6} md={3}>
                                        <Typography variant="body2" sx={{ color: '#888' }}>Largest Loss</Typography>
                                        <Typography variant="body1" sx={{ color: '#f44336' }}>{formatCurrency(results.largestLoss)}</Typography>
                                    </Grid>
                                </Grid>
                            </Paper>

                            {/* Trades Table */}
                            <Paper sx={{ p: 3, bgcolor: '#1a1a1a', borderRadius: 2 }}>
                                <Typography variant="h6" gutterBottom>Trade History</Typography>
                                <TableContainer>
                                    <Table size="small">
                                        <TableHead>
                                            <TableRow>
                                                <TableCell>Date</TableCell>
                                                <TableCell>Symbol</TableCell>
                                                <TableCell>Action</TableCell>
                                                <TableCell align="right">Entry</TableCell>
                                                <TableCell align="right">Exit</TableCell>
                                                <TableCell align="right">PnL</TableCell>
                                            </TableRow>
                                        </TableHead>
                                        <TableBody>
                                            {results.trades?.slice(0, 20).map((trade, idx) => (
                                                <TableRow key={idx}>
                                                    <TableCell>{new Date(trade.date).toLocaleDateString()}</TableCell>
                                                    <TableCell>{trade.symbol}</TableCell>
                                                    <TableCell>
                                                        <Chip
                                                            label={trade.action}
                                                            size="small"
                                                            sx={{
                                                                bgcolor: trade.action === 'BUY' ? '#4caf5020' : '#f4433620',
                                                                color: trade.action === 'BUY' ? '#4caf50' : '#f44336'
                                                            }}
                                                        />
                                                    </TableCell>
                                                    <TableCell align="right">{formatCurrency(trade.entry)}</TableCell>
                                                    <TableCell align="right">{formatCurrency(trade.exit)}</TableCell>
                                                    <TableCell align="right" sx={{ color: trade.pnl >= 0 ? '#4caf50' : '#f44336' }}>
                                                        {formatCurrency(trade.pnl)}
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </TableContainer>
                            </Paper>
                        </motion.div>
                    )}
                </Grid>
            </Grid>

            {/* Trade Details Dialog */}
            <Dialog open={openDetails} onClose={() => setOpenDetails(false)} maxWidth="md" fullWidth>
                <DialogTitle>Trade Details</DialogTitle>
                <DialogContent>
                    {selectedTrade && (
                        <Box>
                            <Typography variant="body2" gutterBottom>
                                <strong>Symbol:</strong> {selectedTrade.symbol}
                            </Typography>
                            <Typography variant="body2" gutterBottom>
                                <strong>Action:</strong> {selectedTrade.action}
                            </Typography>
                            <Typography variant="body2" gutterBottom>
                                <strong>Entry Price:</strong> {formatCurrency(selectedTrade.entry)}
                            </Typography>
                            <Typography variant="body2" gutterBottom>
                                <strong>Exit Price:</strong> {formatCurrency(selectedTrade.exit)}
                            </Typography>
                            <Typography variant="body2" gutterBottom>
                                <strong>PnL:</strong> {formatCurrency(selectedTrade.pnl)}
                            </Typography>
                            <Typography variant="body2" gutterBottom>
                                <strong>Date:</strong> {new Date(selectedTrade.date).toLocaleString()}
                            </Typography>
                        </Box>
                    )}
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setOpenDetails(false)}>Close</Button>
                </DialogActions>
            </Dialog>
        </Container>
    );
};

export default Backtest;