import React, { createContext, useState, useContext, useEffect } from 'react';
import { useAuth } from './AuthContext';
import api from '../services/api';
import webSocketService from '../services/websocket';

const TradingContext = createContext();

export const useTrading = () => {
    const context = useContext(TradingContext);
    if (!context) {
        throw new Error('useTrading must be used within TradingProvider');
    }
    return context;
};

export const TradingProvider = ({ children }) => {
    const { token, isAuthenticated } = useAuth();
    const [positions, setPositions] = useState([]);
    const [balance, setBalance] = useState(null);
    const [signals, setSignals] = useState({});
    const [loading, setLoading] = useState(false);
    const [lastUpdate, setLastUpdate] = useState(null);

    useEffect(() => {
        if (isAuthenticated && token) {
            fetchPositions();
            fetchBalance();
            setupWebSocket();
        }
    }, [isAuthenticated, token]);

    const setupWebSocket = () => {
        webSocketService.connect(token);
        
        webSocketService.on('price_update', (data) => {
            updatePositionPrices(data);
        });
        
        webSocketService.on('trade_executed', () => {
            fetchPositions();
            fetchBalance();
        });
        
        webSocketService.on('signal_update', (data) => {
            setSignals(prev => ({ ...prev, [data.symbol]: data }));
        });
        
        webSocketService.subscribe(['price', 'trades', 'signals']);
    };

    const fetchPositions = async () => {
        try {
            const response = await api.get('/trades/positions');
            setPositions(response.data.positions || []);
            setLastUpdate(new Date());
        } catch (error) {
            console.error('Fetch positions error:', error);
        }
    };

    const fetchBalance = async () => {
        try {
            const response = await api.get('/users/balance');
            setBalance(response.data);
        } catch (error) {
            console.error('Fetch balance error:', error);
        }
    };

    const updatePositionPrices = (priceData) => {
        setPositions(prev => prev.map(pos => {
            if (pos.symbol === priceData.symbol) {
                const pnl = pos.action === 'BUY' 
                    ? (priceData.price - pos.entryPrice) * pos.quantity
                    : (pos.entryPrice - priceData.price) * pos.quantity;
                return { ...pos, currentPrice: priceData.price, pnl };
            }
            return pos;
        }));
    };

    const executeTrade = async (tradeData) => {
        setLoading(true);
        try {
            const response = await api.post('/trades/execute', tradeData);
            if (response.data.success) {
                webSocketService.sendMessage('trade_executed', response.data.trade);
                await fetchPositions();
                await fetchBalance();
            }
            return response.data;
        } finally {
            setLoading(false);
        }
    };

    const closePosition = async (orderId) => {
        setLoading(true);
        try {
            const response = await api.post(`/trades/close/${orderId}`);
            if (response.data.success) {
                await fetchPositions();
                await fetchBalance();
            }
            return response.data;
        } finally {
            setLoading(false);
        }
    };

    const value = {
        positions,
        balance,
        signals,
        loading,
        lastUpdate,
        executeTrade,
        closePosition,
        refreshPositions: fetchPositions,
        refreshBalance: fetchBalance
    };

    return (
        <TradingContext.Provider value={value}>
            {children}
        </TradingContext.Provider>
    );
};