import axios from 'axios';

// CHANGE THIS LINE - Backend is on port 3002, NOT 3000!
const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:3002/api';

const api = axios.create({
    baseURL: API_URL,
    headers: {
        'Content-Type': 'application/json'
    }
});

// Request interceptor to add token
api.interceptors.request.use(
    (config) => {
        const token = localStorage.getItem('token');
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

// Response interceptor for error handling
api.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;

        // Handle token refresh
        if (error.response?.status === 401 && !originalRequest._retry) {
            originalRequest._retry = true;
            
            try {
                const refreshToken = localStorage.getItem('refreshToken');
                const response = await axios.post(`${API_URL}/users/refresh-token`, {
                    refreshToken
                });
                
                const { token, refreshToken: newRefreshToken } = response.data;
                localStorage.setItem('token', token);
                localStorage.setItem('refreshToken', newRefreshToken);
                
                originalRequest.headers.Authorization = `Bearer ${token}`;
                return api(originalRequest);
            } catch (refreshError) {
                // Redirect to login
                localStorage.clear();
                window.location.href = '/login';
                return Promise.reject(refreshError);
            }
        }

        return Promise.reject(error);
    }
);

// API methods
export const auth = {
    register: (data) => api.post('/users/register', data),
    login: (data) => api.post('/users/login', data),
    logout: () => api.post('/users/logout'),
    refreshToken: (data) => api.post('/users/refresh-token', data),
    getProfile: () => api.get('/users/profile'),
    updateProfile: (data) => api.put('/users/profile', data),
    changePassword: (data) => api.post('/users/change-password', data),
    forgotPassword: (data) => api.post('/users/forgot-password', data),
    resetPassword: (data) => api.post('/users/reset-password', data)
};

export const trades = {
    execute: (data) => api.post('/trades/execute', data),
    close: (orderId) => api.post(`/trades/close/${orderId}`),
    closeAll: () => api.post('/trades/close-all'),
    modify: (orderId, data) => api.put(`/trades/${orderId}`, data),
    getPositions: () => api.get('/trades/positions'),
    getHistory: (params) => api.get('/trades/history', { params }),
    getStats: () => api.get('/trades/stats'),
    getTrade: (orderId) => api.get(`/trades/${orderId}`)
};

export const signals = {
    get: (symbol, timeframe) => api.get(`/ai/signal/${symbol}`, { params: { timeframe } }),
    getAggregated: (symbol) => api.get(`/ai/signal/aggregated/${symbol}`),
    getHistory: (symbol) => api.get(`/ai/signal/history/${symbol}`),
    getSMC: (symbol) => api.get(`/ai/smc/${symbol}`)
};

export const payments = {
    createCheckout: (data) => api.post('/payments/create-checkout', data),
    verify: (params) => api.get('/payments/verify', { params }),
    cancelSubscription: (data) => api.post('/payments/cancel-subscription', data),
    getSubscription: () => api.get('/payments/subscription'),
    getHistory: () => api.get('/payments/history'),
    getPortal: () => api.get('/payments/portal')
};

export const backtest = {
    run: (data) => api.post('/backtest/run', data),
    getStatus: (id) => api.get(`/backtest/${id}/status`),
    getHistory: (params) => api.get('/backtest/history', { params }),
    compare: (data) => api.post('/backtest/compare', data),
    delete: (id) => api.delete(`/backtest/${id}`)
};

export default api;