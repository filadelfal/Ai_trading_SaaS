import io from 'socket.io-client';

class WebSocketService {
    constructor() {
        this.socket = null;
        this.listeners = new Map();
    }

    connect(token) {
        this.socket = io(process.env.REACT_APP_WS_URL || 'ws://localhost:3000', {
            auth: { token },
            transports: ['websocket'],
            reconnection: true,
            reconnectionAttempts: 10,
            reconnectionDelay: 1000
        });

        this.socket.on('connect', () => {
            console.log('WebSocket connected');
            this.emit('connected', { message: 'Connected to trading server' });
        });

        this.socket.on('disconnect', (reason) => {
            console.log('WebSocket disconnected:', reason);
        });

        this.socket.on('error', (error) => {
            console.error('WebSocket error:', error);
        });

        // Default event handlers
        this.socket.on('price_update', (data) => {
            this.trigger('price_update', data);
        });

        this.socket.on('trade_executed', (data) => {
            this.trigger('trade_executed', data);
        });

        this.socket.on('signal_update', (data) => {
            this.trigger('signal_update', data);
        });

        this.socket.on('position_closed', (data) => {
            this.trigger('position_closed', data);
        });
    }

    subscribe(channels) {
        if (this.socket) {
            this.socket.emit('subscribe', { channels });
        }
    }

    unsubscribe(channels) {
        if (this.socket) {
            this.socket.emit('unsubscribe', { channels });
        }
    }

    sendMessage(event, data) {
        if (this.socket) {
            this.socket.emit(event, data);
        }
    }

    on(event, callback) {
        if (!this.listeners.has(event)) {
            this.listeners.set(event, []);
        }
        this.listeners.get(event).push(callback);
    }

    off(event, callback) {
        if (this.listeners.has(event)) {
            const callbacks = this.listeners.get(event);
            const index = callbacks.indexOf(callback);
            if (index !== -1) callbacks.splice(index, 1);
        }
    }

    trigger(event, data) {
        if (this.listeners.has(event)) {
            this.listeners.get(event).forEach(callback => callback(data));
        }
    }

    disconnect() {
        if (this.socket) {
            this.socket.disconnect();
            this.socket = null;
        }
    }
}

export default new WebSocketService();