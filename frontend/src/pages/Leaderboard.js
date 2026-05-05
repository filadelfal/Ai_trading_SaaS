import React, { useState, useEffect } from 'react';
import {
    Container,
    Paper,
    Typography,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Avatar,
    Chip,
    Box,
    TextField,
    InputAdornment,
    MenuItem,
    Select,
    FormControl,
    InputLabel,
    Pagination,
    CircularProgress,
    Tabs,
    Tab
} from '@mui/material';
import { Search, TrendingUp, TrendingDown, EmojiEvents, MilitaryTech, School } from '@mui/icons-material';
import { motion } from 'framer-motion';
import { useQuery } from 'react-query';
import axios from 'axios';
import { formatCurrency, formatPercentage } from '../utils/formatters';

const API_URL = process.env.REACT_APP_API_URL;

const Leaderboard = () => {
    const [tabValue, setTabValue] = useState(0);
    const [searchTerm, setSearchTerm] = useState('');
    const [timeframe, setTimeframe] = useState('monthly');
    const [page, setPage] = useState(1);
    const rowsPerPage = 20;

    // Fetch leaderboard data
    const { data: leaderboard, isLoading } = useQuery(
        ['leaderboard', timeframe, page],
        async () => {
            const response = await axios.get(`${API_URL}/leaderboard`, {
                params: { timeframe, page, limit: rowsPerPage }
            });
            return response.data;
        },
        { refetchInterval: 60000 }
    );

    // Fetch user stats
    const { data: userStats } = useQuery(
        'userStats',
        async () => {
            const response = await axios.get(`${API_URL}/users/stats`);
            return response.data;
        },
        { refetchInterval: 30000 }
    );

    const getRankIcon = (rank) => {
        if (rank === 1) return <EmojiEvents sx={{ color: '#ffd700' }} />;
        if (rank === 2) return <MilitaryTech sx={{ color: '#c0c0c0' }} />;
        if (rank === 3) return <School sx={{ color: '#cd7f32' }} />;
        return null;
    };

    const getPerformanceColor = (value) => {
        if (value > 0) return '#4caf50';
        if (value < 0) return '#f44336';
        return '#ff9800';
    };

    const filteredTraders = leaderboard?.traders?.filter(trader =>
        trader.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        trader.username.toLowerCase().includes(searchTerm.toLowerCase())
    ) || [];

    const paginatedTraders = filteredTraders.slice(
        (page - 1) * rowsPerPage,
        page * rowsPerPage
    );

    if (isLoading) {
        return (
            <Box display="flex" justifyContent="center" alignItems="center" minHeight="60vh">
                <CircularProgress />
            </Box>
        );
    }

    return (
        <Container maxWidth="xl" sx={{ py: 4 }}>
            {/* Header */}
            <motion.div
                initial={{ y: -20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.5 }}
            >
                <Typography variant="h4" gutterBottom sx={{ fontWeight: 'bold' }}>
                    Trader Leaderboard
                </Typography>
                <Typography variant="body2" sx={{ color: '#888', mb: 4 }}>
                    Top performing traders ranked by P&L and win rate
                </Typography>
            </motion.div>

            {/* User Stats Card */}
            {userStats && (
                <motion.div
                    initial={{ scale: 0.95, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.3 }}
                >
                    <Paper sx={{ p: 3, mb: 4, bgcolor: '#1a1a1a', borderRadius: 2 }}>
                        <Typography variant="h6" gutterBottom>Your Ranking</Typography>
                        <Box display="flex" justifyContent="space-between" flexWrap="wrap" gap={2}>
                            <Box>
                                <Typography variant="body2" sx={{ color: '#888' }}>Rank</Typography>
                                <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                                    #{userStats.rank || 'N/A'}
                                </Typography>
                            </Box>
                            <Box>
                                <Typography variant="body2" sx={{ color: '#888' }}>Total P&L</Typography>
                                <Typography variant="h4" sx={{ color: userStats.totalPnL >= 0 ? '#4caf50' : '#f44336' }}>
                                    {formatCurrency(userStats.totalPnL)}
                                </Typography>
                            </Box>
                            <Box>
                                <Typography variant="body2" sx={{ color: '#888' }}>Win Rate</Typography>
                                <Typography variant="h4">{formatPercentage(userStats.winRate)}</Typography>
                            </Box>
                            <Box>
                                <Typography variant="body2" sx={{ color: '#888' }}>Best Trade</Typography>
                                <Typography variant="h4" sx={{ color: '#4caf50' }}>
                                    {formatCurrency(userStats.bestTrade)}
                                </Typography>
                            </Box>
                        </Box>
                    </Paper>
                </motion.div>
            )}

            {/* Filters */}
            <Paper sx={{ p: 2, mb: 3, bgcolor: '#1a1a1a', borderRadius: 2 }}>
                <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={2}>
                    <Tabs value={tabValue} onChange={(e, v) => setTabValue(v)}>
                        <Tab label="All Traders" />
                        <Tab label="Verified Only" />
                        <Tab label="Top Gainers" />
                        <Tab label="Top Volume" />
                    </Tabs>

                    <Box display="flex" gap={2}>
                        <FormControl size="small" sx={{ minWidth: 120 }}>
                            <InputLabel>Timeframe</InputLabel>
                            <Select
                                value={timeframe}
                                onChange={(e) => setTimeframe(e.target.value)}
                                label="Timeframe"
                            >
                                <MenuItem value="daily">Daily</MenuItem>
                                <MenuItem value="weekly">Weekly</MenuItem>
                                <MenuItem value="monthly">Monthly</MenuItem>
                                <MenuItem value="allTime">All Time</MenuItem>
                            </Select>
                        </FormControl>

                        <TextField
                            size="small"
                            placeholder="Search traders..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            InputProps={{
                                startAdornment: (
                                    <InputAdornment position="start">
                                        <Search />
                                    </InputAdornment>
                                ),
                            }}
                        />
                    </Box>
                </Box>
            </Paper>

            {/* Leaderboard Table */}
            <TableContainer component={Paper} sx={{ bgcolor: '#1a1a1a', borderRadius: 2 }}>
                <Table>
                    <TableHead>
                        <TableRow>
                            <TableCell sx={{ color: '#fff', fontWeight: 'bold' }}>Rank</TableCell>
                            <TableCell sx={{ color: '#fff', fontWeight: 'bold' }}>Trader</TableCell>
                            <TableCell align="right" sx={{ color: '#fff', fontWeight: 'bold' }}>Total P&L</TableCell>
                            <TableCell align="right" sx={{ color: '#fff', fontWeight: 'bold' }}>Win Rate</TableCell>
                            <TableCell align="right" sx={{ color: '#fff', fontWeight: 'bold' }}>Total Trades</TableCell>
                            <TableCell align="right" sx={{ color: '#fff', fontWeight: 'bold' }}>Volume</TableCell>
                            <TableCell align="right" sx={{ color: '#fff', fontWeight: 'bold' }}>Best Trade</TableCell>
                            <TableCell align="right" sx={{ color: '#fff', fontWeight: 'bold' }}>Sharpe Ratio</TableCell>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {paginatedTraders.map((trader, index) => (
                            <motion.tr
                                key={trader.id}
                                initial={{ opacity: 0, x: -20 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ delay: index * 0.05 }}
                                style={{ borderBottom: '1px solid #333' }}
                            >
                                <TableCell>
                                    <Box display="flex" alignItems="center" gap={1}>
                                        {getRankIcon(trader.rank)}
                                        <Typography fontWeight="bold">#{trader.rank}</Typography>
                                    </Box>
                                </TableCell>
                                <TableCell>
                                    <Box display="flex" alignItems="center" gap={2}>
                                        <Avatar src={trader.avatar} sx={{ width: 40, height: 40 }}>
                                            {trader.name[0]}
                                        </Avatar>
                                        <Box>
                                            <Typography variant="body1" fontWeight="bold">
                                                {trader.name}
                                            </Typography>
                                            <Typography variant="caption" sx={{ color: '#888' }}>
                                                @{trader.username}
                                            </Typography>
                                        </Box>
                                        {trader.isVerified && (
                                            <Chip label="Verified" size="small" color="primary" />
                                        )}
                                    </Box>
                                </TableCell>
                                <TableCell align="right">
                                    <Typography sx={{ color: getPerformanceColor(trader.totalPnL), fontWeight: 'bold' }}>
                                        {formatCurrency(trader.totalPnL)}
                                    </Typography>
                                    <Typography variant="caption" sx={{ color: '#888' }}>
                                        {formatPercentage(trader.totalPnLPercent)}
                                    </Typography>
                                </TableCell>
                                <TableCell align="right">
                                    <Typography fontWeight="bold">
                                        {formatPercentage(trader.winRate)}
                                    </Typography>
                                    <Typography variant="caption" sx={{ color: '#888' }}>
                                        {trader.winningTrades}/{trader.totalTrades}
                                    </Typography>
                                </TableCell>
                                <TableCell align="right">{trader.totalTrades}</TableCell>
                                <TableCell align="right">{formatCurrency(trader.totalVolume)}</TableCell>
                                <TableCell align="right" sx={{ color: '#4caf50' }}>
                                    {formatCurrency(trader.bestTrade)}
                                </TableCell>
                                <TableCell align="right">{trader.sharpeRatio?.toFixed(2) || 'N/A'}</TableCell>
                            </motion.tr>
                        ))}
                    </TableBody>
                </Table>
            </TableContainer>

            {/* Pagination */}
            <Box display="flex" justifyContent="center" mt={4}>
                <Pagination
                    count={Math.ceil(filteredTraders.length / rowsPerPage)}
                    page={page}
                    onChange={(e, value) => setPage(value)}
                    color="primary"
                />
            </Box>
        </Container>
    );
};

export default Leaderboard;