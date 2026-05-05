import React, { useState } from 'react';
import {
    Container,
    Paper,
    Typography,
    Box,
    Avatar,
    TextField,
    Button,
    Grid,
    Divider,
    Switch,
    FormControlLabel,
    Chip,
    Alert,
    CircularProgress,
    Tabs,
    Tab,
    Card,
    CardContent,
    IconButton,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    List,
    ListItem,
    ListItemText,
    ListItemIcon
} from '@mui/material';
import {
    Edit,
    Save,
    Cancel,
    Security,
    Notifications,
    Language,
    Api,
    History,
    Payment,
    VpnKey,
    Delete
} from '@mui/icons-material';
import { useAuth } from '../context/AuthContext';
import { useQuery, useMutation } from 'react-query';
import { motion } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';

const Profile = () => {
    const { user, updateProfile, changePassword } = useAuth();
    const [tabValue, setTabValue] = useState(0);
    const [isEditing, setIsEditing] = useState(false);
    const [loading, setLoading] = useState(false);
    const [formData, setFormData] = useState({
        firstName: user?.firstName || '',
        lastName: user?.lastName || '',
        phoneNumber: user?.phoneNumber || '',
        email: user?.email || ''
    });
    const [passwordData, setPasswordData] = useState({
        currentPassword: '',
        newPassword: '',
        confirmPassword: ''
    });
    const [openApiDialog, setOpenApiDialog] = useState(false);
    const [apiKeys, setApiKeys] = useState(null);

    // Fetch user stats
    const { data: stats } = useQuery(
        'userStats',
        async () => {
            const response = await axios.get('/api/users/stats');
            return response.data;
        },
        { refetchInterval: 30000 }
    );

    // Fetch subscription
    const { data: subscription } = useQuery(
        'subscription',
        async () => {
            const response = await axios.get('/api/payments/subscription');
            return response.data;
        }
    );

    // Fetch API keys
    const fetchApiKeys = async () => {
        const response = await axios.get('/api/users/api-keys');
        setApiKeys(response.data);
        setOpenApiDialog(true);
    };

    const regenerateApiKeys = async () => {
        const response = await axios.post('/api/users/regenerate-api-keys');
        setApiKeys(response.data);
        toast.success('API keys regenerated');
    };

    const handleUpdateProfile = async () => {
        setLoading(true);
        try {
            await updateProfile(formData);
            setIsEditing(false);
            toast.success('Profile updated successfully');
        } catch (error) {
            toast.error(error.message);
        } finally {
            setLoading(false);
        }
    };

    const handleChangePassword = async () => {
        if (passwordData.newPassword !== passwordData.confirmPassword) {
            toast.error('Passwords do not match');
            return;
        }
        
        setLoading(true);
        try {
            await changePassword({
                currentPassword: passwordData.currentPassword,
                newPassword: passwordData.newPassword
            });
            setPasswordData({
                currentPassword: '',
                newPassword: '',
                confirmPassword: ''
            });
            toast.success('Password changed successfully');
        } catch (error) {
            toast.error(error.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <Container maxWidth="lg" sx={{ py: 4 }}>
            <Grid container spacing={4}>
                {/* Sidebar */}
                <Grid item xs={12} md={4}>
                    <motion.div
                        initial={{ x: -20, opacity: 0 }}
                        animate={{ x: 0, opacity: 1 }}
                        transition={{ duration: 0.5 }}
                    >
                        <Paper sx={{ p: 3, bgcolor: '#1a1a1a', borderRadius: 2, textAlign: 'center' }}>
                            <Avatar
                                sx={{
                                    width: 100,
                                    height: 100,
                                    mx: 'auto',
                                    mb: 2,
                                    bgcolor: '#4caf50',
                                    fontSize: 40
                                }}
                            >
                                {user?.firstName?.[0]}{user?.lastName?.[0]}
                            </Avatar>
                            <Typography variant="h5" gutterBottom>
                                {user?.firstName} {user?.lastName}
                            </Typography>
                            <Typography variant="body2" sx={{ color: '#888', mb: 2 }}>
                                @{user?.username || user?.email?.split('@')[0]}
                            </Typography>
                            <Chip
                                label={subscription?.plan || 'Free'}
                                color={subscription?.plan === 'pro' ? 'primary' : 'default'}
                                sx={{ mb: 2 }}
                            />
                            
                            <Divider sx={{ my: 2 }} />
                            
                            <List dense>
                                <ListItem button onClick={() => setTabValue(0)}>
                                    <ListItemIcon><Edit /></ListItemIcon>
                                    <ListItemText primary="Profile Info" />
                                </ListItem>
                                <ListItem button onClick={() => setTabValue(1)}>
                                    <ListItemIcon><VpnKey /></ListItemIcon>
                                    <ListItemText primary="Security" />
                                </ListItem>
                                <ListItem button onClick={() => setTabValue(2)}>
                                    <ListItemIcon><Notifications /></ListItemIcon>
                                    <ListItemText primary="Notifications" />
                                </ListItem>
                                <ListItem button onClick={() => setTabValue(3)}>
                                    <ListItemIcon><Api /></ListItemIcon>
                                    <ListItemText primary="API Keys" />
                                </ListItem>
                                <ListItem button onClick={() => setTabValue(4)}>
                                    <ListItemIcon><History /></ListItemIcon>
                                    <ListItemText primary="Activity" />
                                </ListItem>
                                <ListItem button onClick={() => setTabValue(5)}>
                                    <ListItemIcon><Payment /></ListItemIcon>
                                    <ListItemText primary="Billing" />
                                </ListItem>
                            </List>
                        </Paper>
                    </motion.div>
                </Grid>

                {/* Main Content */}
                <Grid item xs={12} md={8}>
                    <motion.div
                        initial={{ x: 20, opacity: 0 }}
                        animate={{ x: 0, opacity: 1 }}
                        transition={{ duration: 0.5 }}
                    >
                        <Paper sx={{ p: 3, bgcolor: '#1a1a1a', borderRadius: 2 }}>
                            <Tabs value={tabValue} onChange={(e, v) => setTabValue(v)} sx={{ mb: 3 }}>
                                <Tab label="Profile Info" />
                                <Tab label="Security" />
                                <Tab label="Notifications" />
                                <Tab label="API Keys" />
                                <Tab label="Activity" />
                                <Tab label="Billing" />
                            </Tabs>

                            {/* Profile Info Tab */}
                            {tabValue === 0 && (
                                <Box>
                                    <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
                                        <Typography variant="h6">Profile Information</Typography>
                                        {!isEditing ? (
                                            <Button startIcon={<Edit />} onClick={() => setIsEditing(true)}>
                                                Edit
                                            </Button>
                                        ) : (
                                            <Box>
                                                <Button startIcon={<Cancel />} onClick={() => setIsEditing(false)} sx={{ mr: 1 }}>
                                                    Cancel
                                                </Button>
                                                <Button
                                                    startIcon={<Save />}
                                                    onClick={handleUpdateProfile}
                                                    disabled={loading}
                                                    variant="contained"
                                                    color="primary"
                                                >
                                                    {loading ? <CircularProgress size={20} /> : 'Save'}
                                                </Button>
                                            </Box>
                                        )}
                                    </Box>

                                    <Grid container spacing={3}>
                                        <Grid item xs={12} md={6}>
                                            <TextField
                                                fullWidth
                                                label="First Name"
                                                value={formData.firstName}
                                                onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                                                disabled={!isEditing}
                                            />
                                        </Grid>
                                        <Grid item xs={12} md={6}>
                                            <TextField
                                                fullWidth
                                                label="Last Name"
                                                value={formData.lastName}
                                                onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                                                disabled={!isEditing}
                                            />
                                        </Grid>
                                        <Grid item xs={12}>
                                            <TextField
                                                fullWidth
                                                label="Email Address"
                                                value={formData.email}
                                                disabled
                                                helperText="Email cannot be changed. Contact support for assistance."
                                            />
                                        </Grid>
                                        <Grid item xs={12}>
                                            <TextField
                                                fullWidth
                                                label="Phone Number"
                                                value={formData.phoneNumber}
                                                onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })}
                                                disabled={!isEditing}
                                            />
                                        </Grid>
                                    </Grid>

                                    {/* Stats Cards */}
                                    <Grid container spacing={2} sx={{ mt: 4 }}>
                                        <Grid item xs={6} md={3}>
                                            <Card sx={{ bgcolor: '#0a0a0a' }}>
                                                <CardContent>
                                                    <Typography variant="body2" sx={{ color: '#888' }}>Total Trades</Typography>
                                                    <Typography variant="h5">{stats?.totalTrades || 0}</Typography>
                                                </CardContent>
                                            </Card>
                                        </Grid>
                                        <Grid item xs={6} md={3}>
                                            <Card sx={{ bgcolor: '#0a0a0a' }}>
                                                <CardContent>
                                                    <Typography variant="body2" sx={{ color: '#888' }}>Win Rate</Typography>
                                                    <Typography variant="h5" sx={{ color: '#4caf50' }}>
                                                        {stats?.winRate || 0}%
                                                    </Typography>
                                                </CardContent>
                                            </Card>
                                        </Grid>
                                        <Grid item xs={6} md={3}>
                                            <Card sx={{ bgcolor: '#0a0a0a' }}>
                                                <CardContent>
                                                    <Typography variant="body2" sx={{ color: '#888' }}>Total P&L</Typography>
                                                    <Typography variant="h5" sx={{ color: stats?.totalPnL >= 0 ? '#4caf50' : '#f44336' }}>
                                                        ${stats?.totalPnL?.toLocaleString() || 0}
                                                    </Typography>
                                                </CardContent>
                                            </Card>
                                        </Grid>
                                        <Grid item xs={6} md={3}>
                                            <Card sx={{ bgcolor: '#0a0a0a' }}>
                                                <CardContent>
                                                    <Typography variant="body2" sx={{ color: '#888' }}>Sharpe Ratio</Typography>
                                                    <Typography variant="h5">{stats?.sharpeRatio?.toFixed(2) || 'N/A'}</Typography>
                                                </CardContent>
                                            </Card>
                                        </Grid>
                                    </Grid>
                                </Box>
                            )}

                            {/* Security Tab */}
                            {tabValue === 1 && (
                                <Box>
                                    <Typography variant="h6" gutterBottom>Change Password</Typography>
                                    <TextField
                                        fullWidth
                                        type="password"
                                        label="Current Password"
                                        value={passwordData.currentPassword}
                                        onChange={(e) => setPasswordData({ ...passwordData, currentPassword: e.target.value })}
                                        sx={{ mb: 2 }}
                                    />
                                    <TextField
                                        fullWidth
                                        type="password"
                                        label="New Password"
                                        value={passwordData.newPassword}
                                        onChange={(e) => setPasswordData({ ...passwordData, newPassword: e.target.value })}
                                        sx={{ mb: 2 }}
                                    />
                                    <TextField
                                        fullWidth
                                        type="password"
                                        label="Confirm New Password"
                                        value={passwordData.confirmPassword}
                                        onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })}
                                        sx={{ mb: 3 }}
                                    />
                                    <Button
                                        variant="contained"
                                        onClick={handleChangePassword}
                                        disabled={loading}
                                    >
                                        {loading ? <CircularProgress size={20} /> : 'Update Password'}
                                    </Button>

                                    <Divider sx={{ my: 4 }} />

                                    <Typography variant="h6" gutterBottom>Two-Factor Authentication</Typography>
                                    <Alert severity="info" sx={{ mb: 2 }}>
                                        Enhance your account security by enabling 2FA
                                    </Alert>
                                    <Button variant="outlined">Enable 2FA</Button>

                                    <Divider sx={{ my: 4 }} />

                                    <Typography variant="h6" gutterBottom sx={{ color: '#f44336' }}>
                                        Danger Zone
                                    </Typography>
                                    <Paper sx={{ p: 3, bgcolor: '#2a1a1a', border: '1px solid #f44336' }}>
                                        <Typography variant="body2" gutterBottom>
                                            Once you delete your account, there is no going back. All data will be permanently removed.
                                        </Typography>
                                        <Button variant="outlined" color="error" startIcon={<Delete />}>
                                            Delete Account
                                        </Button>
                                    </Paper>
                                </Box>
                            )}

                            {/* API Keys Tab */}
                            {tabValue === 3 && (
                                <Box>
                                    <Typography variant="h6" gutterBottom>API Keys</Typography>
                                    <Typography variant="body2" sx={{ color: '#888', mb: 3 }}>
                                        Use these credentials to access our API programmatically
                                    </Typography>
                                    
                                    <Button variant="contained" onClick={fetchApiKeys} sx={{ mb: 3 }}>
                                        View API Keys
                                    </Button>

                                    <Alert severity="warning">
                                        Keep your API secret safe. It will only be shown once.
                                    </Alert>
                                </Box>
                            )}

                            {/* Billing Tab */}
                            {tabValue === 5 && (
                                <Box>
                                    <Typography variant="h6" gutterBottom>Current Plan</Typography>
                                    <Card sx={{ mb: 3, bgcolor: '#0a0a0a' }}>
                                        <CardContent>
                                            <Box display="flex" justifyContent="space-between" alignItems="center">
                                                <Box>
                                                    <Typography variant="h5" sx={{ color: '#4caf50' }}>
                                                        {subscription?.plan || 'Free'}
                                                    </Typography>
                                                    <Typography variant="body2" sx={{ color: '#888' }}>
                                                        {subscription?.features?.tradesPerMonth === -1 
                                                            ? 'Unlimited trades' 
                                                            : `${subscription?.features?.tradesPerMonth} trades per month`}
                                                    </Typography>
                                                </Box>
                                                <Button variant="outlined" onClick={() => window.location.href = '/pricing'}>
                                                    Upgrade
                                                </Button>
                                            </Box>
                                        </CardContent>
                                    </Card>

                                    <Typography variant="h6" gutterBottom>Billing History</Typography>
                                    <List>
                                        <ListItem>
                                            <ListItemText
                                                primary="No transactions yet"
                                                secondary="Your billing history will appear here"
                                            />
                                        </ListItem>
                                    </List>
                                </Box>
                            )}
                        </Paper>
                    </motion.div>
                </Grid>
            </Grid>

            {/* API Keys Dialog */}
            <Dialog open={openApiDialog} onClose={() => setOpenApiDialog(false)} maxWidth="sm" fullWidth>
                <DialogTitle>Your API Keys</DialogTitle>
                <DialogContent>
                    {apiKeys && (
                        <Box>
                            <TextField
                                fullWidth
                                label="API Key"
                                value={apiKeys.apiKey}
                                InputProps={{ readOnly: true }}
                                sx={{ mb: 2 }}
                            />
                            <TextField
                                fullWidth
                                label="API Secret"
                                value={apiKeys.apiSecret}
                                type="password"
                                InputProps={{ readOnly: true }}
                                sx={{ mb: 2 }}
                            />
                            <Alert severity="warning" sx={{ mb: 2 }}>
                                Store your API secret securely. It will not be shown again!
                            </Alert>
                        </Box>
                    )}
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setOpenApiDialog(false)}>Close</Button>
                    <Button onClick={regenerateApiKeys} color="warning">
                        Regenerate
                    </Button>
                </DialogActions>
            </Dialog>
        </Container>
    );
};

export default Profile;