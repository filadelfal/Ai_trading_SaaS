/*
📱 TELEGRAM BOT SETUP GUIDE

Step 1: Create Bots on Telegram
1. Open Telegram and search for @BotFather
2. Send: /newbot
3. Name: AI Trading VIP Bot
4. Username: AITradingVIPBot (must end with 'bot')
5. Copy the token

Step 2: Create second bot for Pro
1. Send: /newbot again
2. Name: AI Trading Pro Bot
3. Username: AITradingProBot
4. Copy the token

Step 3: Get Chat IDs
1. Add your bot to your group
2. Send any message in the group
3. Visit: https://api.telegram.org/bot<YOUR_BOT_TOKEN>/getUpdates
4. Find "chat":{"id":-100123456789}

Step 4: Add to .env file
VIP_TELEGRAM_BOT_TOKEN=your_vip_token
VIP_TELEGRAM_CHAT_ID=-100123456789
PRO_TELEGRAM_BOT_TOKEN=your_pro_token
PRO_TELEGRAM_CHAT_ID=-100987654321
*/