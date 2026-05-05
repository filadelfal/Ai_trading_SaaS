const axios = require('axios');

class WhatsAppService {
    constructor() {
        this.apiKey = process.env.CALLMEBOT_API_KEY || 'YOUR_API_KEY';
        this.phoneNumber = process.env.WHATSAPP_PHONE_NUMBER || 'YOUR_PHONE_NUMBER';
        this.apiUrl = 'https://api.callmebot.com/whatsapp.php';
    }

    async sendSignal(signal) {
        try {
            const emoji = signal.signal === 'BUY' ? '🟢' : signal.signal === 'SELL' ? '🔴' : '⚪';
            const message = `
${emoji} *AI TRADING SIGNAL* ${emoji}

*Symbol:* ${signal.symbol}
*Signal:* ${signal.signal}
*Confidence:* ${(signal.confidence * 100).toFixed(1)}%
*Entry:* $${signal.entryPrice}
*Take Profit:* $${signal.takeProfit}
*Stop Loss:* $${signal.stopLoss}
*Time:* ${new Date().toLocaleString()}

👉 Trade now: http://localhost:3000
            `.trim();

            const encodedMessage = encodeURIComponent(message);
            await axios.get(this.apiUrl, {
                params: { phone: this.phoneNumber, text: encodedMessage, apikey: this.apiKey }
            });

            console.log('✅ WhatsApp signal sent:', signal.symbol, signal.signal);
            return { success: true };
        } catch (error) {
            console.error('WhatsApp error:', error.message);
            return { success: false };
        }
    }

    async sendTradeAlert(trade) {
        const emoji = trade.action === 'BUY' ? '✅' : '❌';
        const message = `
${emoji} *TRADE EXECUTED* ${emoji}

*Order ID:* ${trade.orderId}
*Symbol:* ${trade.symbol}
*Action:* ${trade.action}
*Quantity:* ${trade.quantity}
*Entry:* $${trade.entryPrice}
*Status:* ${trade.status}

📊 Dashboard: http://localhost:3000
        `.trim();

        const encodedMessage = encodeURIComponent(message);
        try {
            await axios.get(this.apiUrl, {
                params: { phone: this.phoneNumber, text: encodedMessage, apikey: this.apiKey }
            });
            return { success: true };
        } catch (error) {
            console.error('Trade alert error:', error.message);
            return { success: false };
        }
    }
}

module.exports = new WhatsAppService();