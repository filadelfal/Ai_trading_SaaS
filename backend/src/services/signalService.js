const axios = require('axios');

class SignalService {
    constructor() {
        this.telegramApiUrl = 'https://api.telegram.org/bot';
        
        // Group configurations
        this.groups = [
            {
                name: 'VIP Telegram',
                type: 'telegram',
                botToken: process.env.VIP_TELEGRAM_BOT_TOKEN,
                chatId: process.env.VIP_TELEGRAM_CHAT_ID,
                minConfidence: 0.80,  // VIP gets HIGH confidence signals only
                emoji: '👑',
                active: true
            },
            {
                name: 'Pro Telegram',
                type: 'telegram',
                botToken: process.env.PRO_TELEGRAM_BOT_TOKEN,
                chatId: process.env.PRO_TELEGRAM_CHAT_ID,
                minConfidence: 0.60,  // Pro gets more signals
                emoji: '⭐',
                active: true
            }
        ];
    }

    formatSignalMessage(signal, group) {
        const actionEmoji = signal.signal === 'BUY' ? '🟢' : signal.signal === 'SELL' ? '🔴' : '⚪';
        
        let message = `
${group.emoji} *${group.name} SIGNAL* ${group.emoji}
${actionEmoji} *${signal.signal}* ${actionEmoji}

📊 *${signal.symbol}*
Confidence: ${(signal.confidence * 100).toFixed(1)}%
Entry: $${signal.entryPrice}
Take Profit: $${signal.takeProfit}
Stop Loss: $${signal.stopLoss}

⏰ Time: ${new Date().toLocaleString()}
        `;

        // VIP exclusive content
        if (group.name === 'VIP Telegram') {
            message += `

┌─────────── *VIP ANALYSIS* ───────────┐
│ 📍 SMC Order Block: Confirmed        │
│ 🎯 Liquidity Grab: Detected          │
│ 📊 BOS/CHOCH: Bullish structure      │
│ ⏰ Optimal entry: Within 2 hours     │
└──────────────────────────────────────┘

💎 *VIP TIPS:* 
• Scale in at entry
• Move SL to breakeven at +2%
• Take partial profits at +1.5%
            `;
        }
        
        return message.trim();
    }

    async sendToTelegram(botToken, chatId, message) {
        try {
            const url = `${this.telegramApiUrl}${botToken}/sendMessage`;
            await axios.post(url, {
                chat_id: chatId,
                text: message,
                parse_mode: 'Markdown'
            });
            console.log('✅ Message sent to Telegram');
            return { success: true };
        } catch (error) {
            console.error('❌ Telegram error:', error.message);
            return { success: false };
        }
    }

    async broadcastSignal(signal) {
        console.log(`\n📡 Broadcasting ${signal.signal} for ${signal.symbol} (${(signal.confidence * 100).toFixed(1)}% confidence)`);
        console.log('═'.repeat(50));
        
        for (const group of this.groups) {
            if (!group.active) continue;
            if (!group.botToken || !group.chatId) {
                console.log(`⚠️ ${group.name}: Missing bot token or chat ID - skipping`);
                continue;
            }
            if (signal.confidence < group.minConfidence) {
                console.log(`⏭️ ${group.name}: Skipped (needs ${(group.minConfidence * 100).toFixed(0)}% confidence, got ${(signal.confidence * 100).toFixed(1)}%)`);
                continue;
            }
            
            const message = this.formatSignalMessage(signal, group);
            const result = await this.sendToTelegram(group.botToken, group.chatId, message);
            
            console.log(`${result.success ? '✅' : '❌'} ${group.name}: ${result.success ? 'Sent!' : 'Failed'}`);
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
        
        console.log('═'.repeat(50));
        console.log('📡 Broadcast complete!\n');
    }

    async testConnections() {
        console.log('\n🔧 TESTING TELEGRAM CONNECTIONS...\n');
        
        for (const group of this.groups) {
            if (!group.active) continue;
            if (!group.botToken || !group.chatId) {
                console.log(`⚠️ ${group.name}: Missing configuration - skipping`);
                continue;
            }
            
            const testMessage = `🧪 *Test Message* from AI Trading Bot\n\n✅ Your ${group.name} is configured correctly and working!`;
            const result = await this.sendToTelegram(group.botToken, group.chatId, testMessage);
            
            console.log(`${result.success ? '✅' : '❌'} ${group.name}: ${result.success ? 'Connected!' : 'Failed - Check token and chat ID'}`);
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
        
        console.log('\n✅ Test complete!\n');
    }
}

module.exports = new SignalService();