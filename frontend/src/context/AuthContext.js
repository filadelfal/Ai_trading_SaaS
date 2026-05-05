import React, { createContext, useState, useContext, useEffect } from 'react';
import { auth } from '../services/api';
import toast from 'react-hot-toast';

const AuthContext = createContext();

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within AuthProvider');
    }
    return context;
};

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isAuthenticated, setIsAuthenticated] = useState(false);

    useEffect(() => {
        checkAuth();
    }, []);

    const checkAuth = async () => {
        const token = localStorage.getItem('token');
        if (!token) {
            setLoading(false);
            return;
        }

        try {
            const response = await auth.getProfile();
            setUser(response.data.user);
            setIsAuthenticated(true);
        } catch (error) {
            localStorage.clear();
            setUser(null);
            setIsAuthenticated(false);
        } finally {
            setLoading(false);
        }
    };

    const register = async (userData) => {
        const response = await auth.register(userData);
        if (response.data.success) {
            toast.success('Registration successful! Please login.');
            return response.data;
        }
        throw new Error(response.data.error);
    };

    const login = async (email, password) => {
        const response = await auth.login({ email, password });
        if (response.data.success) {
            const { token, refreshToken, user } = response.data;
            localStorage.setItem('token', token);
            localStorage.setItem('refreshToken', refreshToken);
            setUser(user);
            setIsAuthenticated(true);
            toast.success(`Welcome back, ${user.firstName}!`);
            return response.data;
        }
        throw new Error(response.data.error);
    };

    const logout = async () => {
        try {
            await auth.logout();
        } catch (error) {
            console.error('Logout error:', error);
        } finally {
            localStorage.clear();
            setUser(null);
            setIsAuthenticated(false);
            toast.success('Logged out successfully');
        }
    };

    const updateProfile = async (data) => {
        const response = await auth.updateProfile(data);
        if (response.data.success) {
            setUser(response.data.user);
            toast.success('Profile updated successfully');
            return response.data;
        }
        throw new Error(response.data.error);
    };

    const changePassword = async (data) => {
        const response = await auth.changePassword(data);
        if (response.data.success) {
            toast.success('Password changed successfully');
            return response.data;
        }
        throw new Error(response.data.error);
    };

    const value = {
        user,
        loading,
        isAuthenticated,
        register,
        login,
        logout,
        updateProfile,
        changePassword
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};