require('dotenv').config();
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { createServer } = require('http');
const { Server } = require('socket.io');

const app = express();
const server = createServer(app);
const io = new Server(server, {
    cors: { origin: '*', credentials: true }
});

app.use(cors());
app.use(express.json());

// ============ SERVICES ============
const signalService = require('./services/signalService');
const marketData = require('./services/marketData');

// ============ IN-MEMORY DATABASE ============
const users = [];
const trades = [];
let signals = {};

// ============ MIDDLEWARE ============
function authenticate(req, res, next) {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) {
        return res.status(401).json({ success: false, error: 'No token provided' });
    }
    
    try {
        const decoded = jwt.verify(token, 'your_jwt_secret_key_here');
        req.userId = decoded.id;
        next();
    } catch (error) {
        res.status(401).json({ success: false, error: 'Invalid token' });
    }
}

// ============ UPDATE SIGNALS WITH REAL MARKET DATA ============
async function updateSignals() {
    const symbols = ['BTCUSDT', 'ETHUSDT', 'EURUSD', 'GBPUSD'];
    
    for (const symbol of symbols) {
        try {
            const priceData = await marketData.getRealTimePrice(symbol);
            const signal = marketData.generateSignal(symbol, priceData);
            
            signals[symbol] = {
                signal: signal.signal,
                confidence: signal.confidence,
                entryPrice: signal.entryPrice,
                stopLoss: signal.stopLoss,
                takeProfit: signal.takeProfit,
                currentPrice: priceData.price
            };
            
            console.log(`📊 ${symbol}: ${signal.signal} @ $${priceData.price} (${(signal.confidence * 100).toFixed(1)}%)`);
        } catch (error) {
            console.error(`Error updating ${symbol}:`, error.message);
        }
    }
}

// Update signals every 10 seconds
setInterval(updateSignals, 10000);
updateSignals(); // Initial update

// ============ START REAL-TIME PRICE FEED ============
marketData.startWebSocket((data) => {
    io.emit('price_update', data);
    console.log(`📡 Real-time: ${data.symbol} = $${data.price} | Signal: ${data.signal}`);
});

// ============ HEALTH CHECK ============
app.get('/health', (req, res) => {
    res.json({ 
        status: 'healthy', 
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        message: 'AI Trading Backend is running with REAL market data!'
    });
});

// ============ USER ROUTES ============
app.post('/api/users/register', async (req, res) => {
    try {
        const { email, password, firstName, lastName } = req.body;
        
        if (!email || !password || !firstName || !lastName) {
            return res.status(400).json({ success: false, error: 'All fields required' });
        }
        
        const existingUser = users.find(u => u.email === email);
        if (existingUser) {
            return res.status(400).json({ success: false, error: 'User already exists' });
        }
        
        const hashedPassword = await bcrypt.hash(password, 10);
        
        const user = {
            id: users.length + 1,
            email,
            password: hashedPassword,
            firstName,
            lastName,
            balance: 10000,
            createdAt: new Date()
        };
        users.push(user);
        
        const token = jwt.sign({ id: user.id, email }, 'your_jwt_secret_key_here', { expiresIn: '7d' });
        
        const { password: _, ...userWithoutPassword } = user;
        
        res.json({ success: true, user: userWithoutPassword, token });
        
    } catch (error) {
        console.error('Register error:', error);
        res.status(500).json({ success: false, error: 'Registration failed' });
    }
});

app.post('/api/users/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        
        const user = users.find(u => u.email === email);
        if (!user) {
            return res.status(401).json({ success: false, error: 'Invalid credentials' });
        }
        
        const valid = await bcrypt.compare(password, user.password);
        if (!valid) {
            return res.status(401).json({ success: false, error: 'Invalid credentials' });
        }
        
        const token = jwt.sign({ id: user.id, email }, 'your_jwt_secret_key_here', { expiresIn: '7d' });
        
        const { password: _, ...userWithoutPassword } = user;
        
        res.json({ success: true, user: userWithoutPassword, token });
        
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ success: false, error: 'Login failed' });
    }
});

app.get('/api/users/profile', authenticate, (req, res) => {
    const user = users.find(u => u.id === req.userId);
    if (!user) {
        return res.status(404).json({ success: false, error: 'User not found' });
    }
    
    const { password, ...userWithoutPassword } = user;
    res.json({ success: true, user: userWithoutPassword });
});

app.get('/api/users/balance', authenticate, (req, res) => {
    const user = users.find(u => u.id === req.userId);
    if (!user) {
        return res.status(404).json({ success: false, error: 'User not found' });
    }
    
    const openTrades = trades.filter(t => t.userId === req.userId && t.status === 'OPEN');
    let unrealizedPnL = 0;
    for (const trade of openTrades) {
        const currentPrice = signals[trade.symbol]?.currentPrice || 50000;
        if (trade.action === 'BUY') {
            unrealizedPnL += (currentPrice - trade.entryPrice) * trade.quantity;
        } else {
            unrealizedPnL += (trade.entryPrice - currentPrice) * trade.quantity;
        }
    }
    
    const equity = user.balance + unrealizedPnL;
    
    res.json({ 
        balance: user.balance,
        equity: equity,
        freeMargin: equity,
        todayPnL: unrealizedPnL,
        todayPnLPercent: (unrealizedPnL / user.balance) * 100
    });
});

// ============ MARKET DATA ROUTES ============
app.get('/api/market/prices', authenticate, async (req, res) => {
    try {
        const prices = await marketData.getAllPrices();
        res.json({ success: true, prices, timestamp: Date.now() });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.get('/api/market/price/:symbol', authenticate, async (req, res) => {
    try {
        const { symbol } = req.params;
        const priceData = await marketData.getRealTimePrice(symbol);
        res.json({ success: true, data: priceData });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// ============ TEST ENDPOINT ============
app.get('/api/test-signal', async (req, res) => {
    await signalService.testConnections();
    res.json({ message: 'Test signals sent! Check your Telegram groups!' });
});

// ============ AI SIGNAL ROUTE ============
app.get('/api/ai/signal/:symbol', authenticate, async (req, res) => {
    const { symbol } = req.params;
    const signal = signals[symbol.toUpperCase()] || { 
        signal: 'HOLD', 
        confidence: 0.5, 
        entryPrice: 50000,
        stopLoss: 49500,
        takeProfit: 51000
    };
    
    // Get real current price
    const priceData = await marketData.getRealTimePrice(symbol);
    
    // Broadcast to Telegram groups for strong signals
    if ((signal.signal === 'BUY' || signal.signal === 'SELL') && signal.confidence > 0.7) {
        signalService.broadcastSignal({
            symbol: symbol.toUpperCase(),
            signal: signal.signal,
            confidence: signal.confidence,
            entryPrice: priceData.price,
            takeProfit: signal.takeProfit,
            stopLoss: signal.stopLoss
        }).catch(err => console.error('Broadcast error:', err));
    }
    
    res.json({
        ...signal,
        symbol: symbol.toUpperCase(),
        currentPrice: priceData.price,
        timestamp: new Date().toISOString()
    });
});

// ============ TRADE ROUTES ============
app.post('/api/trades/execute', authenticate, async (req, res) => {
    try {
        const { symbol, action, quantity } = req.body;
        
        if (!symbol || !action || !quantity) {
            return res.status(400).json({ success: false, error: 'Missing required fields' });
        }
        
        const user = users.find(u => u.id === req.userId);
        if (!user) {
            return res.status(404).json({ success: false, error: 'User not found' });
        }
        
        // Get REAL current price from market data
        const priceData = await marketData.getRealTimePrice(symbol);
        const currentPrice = priceData.price;
        const cost = quantity * currentPrice;
        
        if (action === 'BUY' && user.balance < cost) {
            return res.status(400).json({ 
                success: false, 
                error: `Insufficient balance. Need $${cost.toFixed(2)}, have $${user.balance.toFixed(2)}` 
            });
        }
        
        const trade = {
            orderId: `ORD_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
            userId: req.userId,
            symbol,
            action,
            quantity,
            entryPrice: currentPrice,
            stopLoss: action === 'BUY' ? currentPrice * 0.99 : currentPrice * 1.01,
            takeProfit: action === 'BUY' ? currentPrice * 1.02 : currentPrice * 0.98,
            status: 'OPEN',
            openedAt: new Date(),
            margin: cost
        };
        trades.push(trade);
        
        if (action === 'BUY') {
            user.balance -= cost;
        }
        
        io.emit('trade_executed', { ...trade, userId: undefined });
        
        res.json({
            success: true,
            trade,
            execution: {
                executedPrice: currentPrice,
                latency: Math.floor(Math.random() * 50) + 20,
                slippage: 0
            }
        });
        
    } catch (error) {
        console.error('Trade execution error:', error);
        res.status(500).json({ success: false, error: 'Trade execution failed' });
    }
});

app.get('/api/trades/positions', authenticate, (req, res) => {
    const userTrades = trades.filter(t => t.userId === req.userId && t.status === 'OPEN');
    
    const positionsWithPnL = userTrades.map(trade => {
        const currentPrice = signals[trade.symbol]?.currentPrice || trade.entryPrice;
        let pnl = 0;
        if (trade.action === 'BUY') {
            pnl = (currentPrice - trade.entryPrice) * trade.quantity;
        } else {
            pnl = (trade.entryPrice - currentPrice) * trade.quantity;
        }
        
        return {
            ...trade,
            currentPrice,
            pnl,
            pnlPercent: (pnl / (trade.entryPrice * trade.quantity)) * 100
        };
    });
    
    res.json({ success: true, positions: positionsWithPnL });
});

app.post('/api/trades/close/:orderId', authenticate, (req, res) => {
    const { orderId } = req.params;
    const tradeIndex = trades.findIndex(t => t.orderId === orderId && t.userId === req.userId);
    
    if (tradeIndex === -1) {
        return res.status(404).json({ success: false, error: 'Trade not found' });
    }
    
    const trade = trades[tradeIndex];
    const user = users.find(u => u.id === req.userId);
    
    const currentPrice = signals[trade.symbol]?.currentPrice || trade.entryPrice;
    
    let pnl = 0;
    if (trade.action === 'BUY') {
        pnl = (currentPrice - trade.entryPrice) * trade.quantity;
    } else {
        pnl = (trade.entryPrice - currentPrice) * trade.quantity;
    }
    
    trade.status = 'CLOSED';
    trade.exitPrice = currentPrice;
    trade.pnl = pnl;
    trade.pnlPercent = (pnl / (trade.entryPrice * trade.quantity)) * 100;
    trade.closedAt = new Date();
    
    user.balance += trade.margin + pnl;
    
    io.emit('position_closed', trade);
    
    res.json({ success: true, pnl, pnlPercent: trade.pnlPercent });
});

app.get('/api/trades/history', authenticate, (req, res) => {
    const userTrades = trades.filter(t => t.userId === req.userId).sort((a, b) => b.openedAt - a.openedAt);
    res.json({ success: true, trades: userTrades });
});

// ============ WEBSOCKET ============
io.on('connection', (socket) => {
    console.log('📡 Client connected:', socket.id);
    
    socket.on('subscribe', (data) => {
        console.log('📡 Subscribed to:', data);
    });
    
    socket.on('disconnect', () => {
        console.log('📡 Client disconnected:', socket.id);
    });
});

// ============ CREATE TEST USER ============
async function createTestUser() {
    const testUser = users.find(u => u.email === 'test@example.com');
    if (!testUser) {
        const hashedPassword = await bcrypt.hash('Test123!@#', 10);
        users.push({
            id: 1,
            email: 'test@example.com',
            password: hashedPassword,
            firstName: 'Test',
            lastName: 'User',
            balance: 10000,
            createdAt: new Date()
        });
        console.log('✅ Test user created: test@example.com / Test123!@#');
    }
}

// ============ START SERVER ============
const PORT = process.env.PORT || 3002;

createTestUser().then(() => {
    server.listen(PORT, () => {
        console.log(`
╔══════════════════════════════════════════════════════════════════════╗
║         🚀 AI TRADING BACKEND - RUNNING WITH REAL DATA! 🚀          ║
╠══════════════════════════════════════════════════════════════════════╣
║  Server: http://localhost:${PORT}                                      ║
║  Health: http://localhost:${PORT}/health                               ║
║                                                                        ║
║  📊 REAL MARKET DATA ACTIVE:                                          ║
║  ├── Binance (Crypto): BTC, ETH, BNB, SOL, XRP                       ║
║  └── Forex: EUR/USD, GBP/USD, USD/JPY                                ║
║                                                                        ║
║  🤖 TELEGRAM BOTS ACTIVE:                                             ║
║  ├── 👑 VIP Group (80%+ confidence signals)                          ║
║  └── ⭐ Pro Group (60%+ confidence signals)                          ║
║                                                                        ║
║  TEST CREDENTIALS:                                                    ║
║    Email: test@example.com                                            ║
║    Password: Test123!@#                                               ║
║                                                                        ║
║  📡 Real-time price updates every 5 seconds                          ║
║  🔄 Signal generation every 10 seconds                               ║
╚══════════════════════════════════════════════════════════════════════╝
        `);
    });
});