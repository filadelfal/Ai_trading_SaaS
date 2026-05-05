import React, { useState, useEffect } from 'react';
import axios from 'axios';

const API_URL = 'http://localhost:3000/api';

function Dashboard() {
    const [token, setToken] = useState(localStorage.getItem('token'));
    const [user, setUser] = useState(null);
    const [signal, setSignal] = useState(null);
    const [balance, setBalance] = useState(null);
    const [positions, setPositions] = useState([]);
    const [loading, setLoading] = useState(false);
    const [tradeForm, setTradeForm] = useState({ symbol: 'BTCUSDT', action: 'BUY', quantity: 0.01 });
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [isLogin, setIsLogin] = useState(true);

    axios.interceptors.request.use(config => {
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
    });

    useEffect(() => {
        if (token) {
            fetchUserData();
            fetchSignal();
        }
    }, [token]);

    const fetchUserData = async () => {
        try {
            const [profileRes, balanceRes, positionsRes] = await Promise.all([
                axios.get(`${API_URL}/users/profile`),
                axios.get(`${API_URL}/users/balance`),
                axios.get(`${API_URL}/trades/positions`)
            ]);
            setUser(profileRes.data.user);
            setBalance(balanceRes.data);
            setPositions(positionsRes.data.positions || []);
        } catch (error) {
            console.error('Fetch error:', error);
        }
    };

    const fetchSignal = async () => {
        try {
            const response = await axios.get(`${API_URL}/ai/signal/BTCUSDT`);
            setSignal(response.data);
        } catch (error) {
            console.error('Signal error:', error);
        }
    };

    const handleLogin = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            const response = await axios.post(`${API_URL}/users/login`, { email, password });
            const { token: newToken, user } = response.data;
            localStorage.setItem('token', newToken);
            setToken(newToken);
            setUser(user);
        } catch (error) {
            alert('Login failed: ' + (error.response?.data?.error || 'Unknown error'));
        } finally {
            setLoading(false);
        }
    };

    const handleRegister = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            const response = await axios.post(`${API_URL}/users/register`, {
                email,
                password,
                firstName: 'Test',
                lastName: 'User'
            });
            const { token: newToken, user } = response.data;
            localStorage.setItem('token', newToken);
            setToken(newToken);
            setUser(user);
        } catch (error) {
            alert('Registration failed: ' + (error.response?.data?.error || 'Unknown error'));
        } finally {
            setLoading(false);
        }
    };

    const handleLogout = () => {
        localStorage.removeItem('token');
        setToken(null);
        setUser(null);
    };

    const handleTrade = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            const response = await axios.post(`${API_URL}/trades/execute`, tradeForm);
            alert(`Trade executed! Order ID: ${response.data.trade.orderId}`);
            fetchUserData();
            fetchSignal();
        } catch (error) {
            alert('Trade failed: ' + (error.response?.data?.error || 'Unknown error'));
        } finally {
            setLoading(false);
        }
    };

    if (!token) {
        return (
            <div style={{ 
                minHeight: '100vh', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                background: 'linear-gradient(135deg, #0a0a0a 0%, #1a1a1a 100%)',
                fontFamily: 'Arial, sans-serif'
            }}>
                <div style={{
                    background: '#1a1a1a',
                    padding: '40px',
                    borderRadius: '16px',
                    width: '400px',
                    boxShadow: '0 10px 40px rgba(0,0,0,0.5)'
                }}>
                    <h1 style={{ color: '#4caf50', textAlign: 'center', marginBottom: '30px' }}>
                        AI Trading Platform
                    </h1>
                    
                    <div style={{ display: 'flex', gap: '10px', marginBottom: '20px' }}>
                        <button 
                            onClick={() => setIsLogin(true)}
                            style={{
                                flex: 1,
                                padding: '10px',
                                background: isLogin ? '#4caf50' : '#333',
                                border: 'none',
                                color: 'white',
                                cursor: 'pointer',
                                borderRadius: '8px'
                            }}
                        >
                            Login
                        </button>
                        <button 
                            onClick={() => setIsLogin(false)}
                            style={{
                                flex: 1,
                                padding: '10px',
                                background: !isLogin ? '#4caf50' : '#333',
                                border: 'none',
                                color: 'white',
                                cursor: 'pointer',
                                borderRadius: '8px'
                            }}
                        >
                            Register
                        </button>
                    </div>

                    <form onSubmit={isLogin ? handleLogin : handleRegister}>
                        <input
                            type="email"
                            placeholder="Email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '12px',
                                marginBottom: '15px',
                                background: '#333',
                                border: 'none',
                                borderRadius: '8px',
                                color: 'white',
                                fontSize: '16px'
                            }}
                            required
                        />
                        <input
                            type="password"
                            placeholder="Password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '12px',
                                marginBottom: '20px',
                                background: '#333',
                                border: 'none',
                                borderRadius: '8px',
                                color: 'white',
                                fontSize: '16px'
                            }}
                            required
                        />
                        <button
                            type="submit"
                            disabled={loading}
                            style={{
                                width: '100%',
                                padding: '12px',
                                background: '#4caf50',
                                border: 'none',
                                borderRadius: '8px',
                                color: 'white',
                                fontSize: '16px',
                                fontWeight: 'bold',
                                cursor: 'pointer'
                            }}
                        >
                            {loading ? 'Loading...' : (isLogin ? 'Login' : 'Register')}
                        </button>
                    </form>

                    <p style={{ color: '#888', fontSize: '12px', textAlign: 'center', marginTop: '15px' }}>
                        Test: test@example.com / Test123!@#
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div style={{
            minHeight: '100vh',
            background: '#0a0a0a',
            color: 'white',
            fontFamily: 'Arial, sans-serif',
            padding: '20px'
        }}>
            <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '30px',
                padding: '20px',
                background: '#1a1a1a',
                borderRadius: '12px'
            }}>
                <h1 style={{ color: '#4caf50', margin: 0 }}>🤖 AI Trading Dashboard</h1>
                <div>
                    <span style={{ marginRight: '15px' }}>👋 {user?.firstName} {user?.lastName}</span>
                    <button onClick={handleLogout} style={{
                        padding: '8px 16px',
                        background: '#f44336',
                        border: 'none',
                        borderRadius: '8px',
                        color: 'white',
                        cursor: 'pointer'
                    }}>Logout</button>
                </div>
            </div>

            <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
                gap: '20px',
                marginBottom: '30px'
            }}>
                <div style={{ background: '#1a1a1a', padding: '20px', borderRadius: '12px' }}>
                    <h3>Balance</h3>
                    <p style={{ fontSize: '28px', fontWeight: 'bold', color: '#4caf50' }}>
                        ${balance?.balance?.toFixed(2) || '0'}
                    </p>
                </div>
                <div style={{ background: '#1a1a1a', padding: '20px', borderRadius: '12px' }}>
                    <h3>Equity</h3>
                    <p style={{ fontSize: '28px', fontWeight: 'bold', color: '#4caf50' }}>
                        ${balance?.equity?.toFixed(2) || '0'}
                    </p>
                </div>
                <div style={{ background: '#1a1a1a', padding: '20px', borderRadius: '12px' }}>
                    <h3>Today's P&L</h3>
                    <p style={{ fontSize: '28px', fontWeight: 'bold', color: balance?.todayPnL >= 0 ? '#4caf50' : '#f44336' }}>
                        ${balance?.todayPnL?.toFixed(2) || '0'}
                    </p>
                </div>
            </div>

            <div style={{
                background: '#1a1a1a',
                padding: '30px',
                borderRadius: '12px',
                textAlign: 'center',
                marginBottom: '30px'
            }}>
                <h2>📊 AI Trading Signal</h2>
                <div style={{
                    fontSize: '48px',
                    fontWeight: 'bold',
                    color: signal?.signal === 'BUY' ? '#4caf50' : signal?.signal === 'SELL' ? '#f44336' : '#ff9800',
                    margin: '20px 0'
                }}>
                    {signal?.signal || 'HOLD'}
                </div>
                <div style={{
                    background: '#333',
                    height: '10px',
                    borderRadius: '5px',
                    overflow: 'hidden',
                    marginBottom: '10px'
                }}>
                    <div style={{
                        width: `${(signal?.confidence || 0) * 100}%`,
                        height: '100%',
                        background: signal?.signal === 'BUY' ? '#4caf50' : signal?.signal === 'SELL' ? '#f44336' : '#ff9800'
                    }}></div>
                </div>
                <p>Confidence: {((signal?.confidence || 0) * 100).toFixed(1)}%</p>
            </div>

            <div style={{
                background: '#1a1a1a',
                padding: '30px',
                borderRadius: '12px',
                marginBottom: '30px'
            }}>
                <h2>📝 Execute Trade</h2>
                <form onSubmit={handleTrade} style={{ display: 'flex', gap: '15px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <select
                        value={tradeForm.symbol}
                        onChange={(e) => setTradeForm({ ...tradeForm, symbol: e.target.value })}
                        style={{
                            padding: '10px',
                            background: '#333',
                            border: 'none',
                            borderRadius: '8px',
                            color: 'white',
                            flex: 1
                        }}
                    >
                        <option>BTCUSDT</option>
                        <option>ETHUSDT</option>
                        <option>EURUSD</option>
                    </select>

                    <select
                        value={tradeForm.action}
                        onChange={(e) => setTradeForm({ ...tradeForm, action: e.target.value })}
                        style={{
                            padding: '10px',
                            background: '#333',
                            border: 'none',
                            borderRadius: '8px',
                            color: 'white',
                            flex: 1
                        }}
                    >
                        <option>BUY</option>
                        <option>SELL</option>
                    </select>

                    <input
                        type="number"
                        placeholder="Quantity"
                        value={tradeForm.quantity}
                        onChange={(e) => setTradeForm({ ...tradeForm, quantity: parseFloat(e.target.value) })}
                        step="0.01"
                        style={{
                            padding: '10px',
                            background: '#333',
                            border: 'none',
                            borderRadius: '8px',
                            color: 'white',
                            flex: 1
                        }}
                    />

                    <button
                        type="submit"
                        disabled={loading}
                        style={{
                            padding: '10px 30px',
                            background: tradeForm.action === 'BUY' ? '#4caf50' : '#f44336',
                            border: 'none',
                            borderRadius: '8px',
                            color: 'white',
                            fontWeight: 'bold',
                            cursor: 'pointer'
                        }}
                    >
                        {loading ? 'Processing...' : tradeForm.action}
                    </button>
                </form>
            </div>

            <div style={{
                background: '#1a1a1a',
                padding: '30px',
                borderRadius: '12px'
            }}>
                <h2>📈 Open Positions</h2>
                {positions.length === 0 ? (
                    <p style={{ color: '#888', textAlign: 'center' }}>No open positions</p>
                ) : (
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                            <tr style={{ borderBottom: '1px solid #333', textAlign: 'left' }}>
                                <th style={{ padding: '10px' }}>Symbol</th>
                                <th style={{ padding: '10px' }}>Action</th>
                                <th style={{ padding: '10px' }}>Quantity</th>
                                <th style={{ padding: '10px' }}>Entry</th>
                                <th style={{ padding: '10px' }}>Current</th>
                                <th style={{ padding: '10px' }}>P&L</th>
                            </tr>
                        </thead>
                        <tbody>
                            {positions.map((pos, i) => (
                                <tr key={i} style={{ borderBottom: '1px solid #333' }}>
                                    <td style={{ padding: '10px' }}>{pos.symbol}</td>
                                    <td style={{ padding: '10px', color: pos.action === 'BUY' ? '#4caf50' : '#f44336' }}>{pos.action}</td>
                                    <td style={{ padding: '10px' }}>{pos.quantity}</td>
                                    <td style={{ padding: '10px' }}>${pos.entryPrice}</td>
                                    <td style={{ padding: '10px' }}>${pos.currentPrice}</td>
                                    <td style={{ padding: '10px', color: pos.pnl >= 0 ? '#4caf50' : '#f44336' }}>
                                        ${pos.pnl?.toFixed(2)} ({pos.pnlPercent?.toFixed(2)}%)
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
}

export default Dashboard;