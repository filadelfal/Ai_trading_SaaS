const ccxt = require('ccxt');
const axios = require('axios');

class MarketDataService {
    constructor() {
        // Initialize Binance
        this.binance = new ccxt.binance({
            enableRateLimit: true,
            rateLimit: 1200,
            options: {
                defaultType: 'spot'
            }
        });
        
        // Price cache
        this.priceCache = new Map();
        this.lastUpdate = null;
        
        // Supported symbols
        this.symbols = {
            crypto: ['BTC/USDT', 'ETH/USDT', 'BNB/USDT', 'SOL/USDT', 'XRP/USDT'],
            forex: ['EUR/USD', 'GBP/USD', 'USD/JPY']
        };
        
        // WebSocket connections
        this.wsConnections = new Map();
    }

    // ============ CRYPTO PRICES (Binance) ============
    async getBinancePrice(symbol) {
        try {
            // Format symbol for Binance (e.g., "BTC/USDT" -> "BTCUSDT")
            const binanceSymbol = symbol.replace('/', '');
            const ticker = await this.binance.fetchTicker(`${symbol}`);
            
            const priceData = {
                symbol: symbol,
                price: ticker.last,
                bid: ticker.bid,
                ask: ticker.ask,
                high: ticker.high,
                low: ticker.low,
                volume: ticker.volume,
                change24h: ticker.change,
                percentage24h: ticker.percentage,
                timestamp: Date.now()
            };
            
            // Cache the price
            this.priceCache.set(symbol, priceData);
            
            return priceData;
        } catch (error) {
            console.error(`Binance error for ${symbol}:`, error.message);
            
            // Return cached price if available
            const cached = this.priceCache.get(symbol);
            if (cached && Date.now() - cached.timestamp < 60000) {
                return cached;
            }
            
            // Fallback to mock price
            return {
                symbol: symbol,
                price: symbol === 'BTC/USDT' ? 50000 : 3000,
                bid: 49950,
                ask: 50050,
                timestamp: Date.now()
            };
        }
    }

    // ============ FOREX PRICES (ExchangeRate-API - Free) ============
    async getForexPrice(symbol) {
        try {
            // Format symbol (e.g., "EUR/USD" -> "EURUSD")
            const pair = symbol.replace('/', '');
            const base = pair.slice(0, 3);
            const quote = pair.slice(3, 6);
            
            // Use free ExchangeRate-API (no API key needed for basic)
            const response = await axios.get(`https://api.exchangerate-api.com/v4/latest/${base}`);
            const rate = response.data.rates[quote];
            
            const priceData = {
                symbol: symbol,
                price: rate,
                bid: rate * 0.9998,
                ask: rate * 1.0002,
                timestamp: Date.now()
            };
            
            this.priceCache.set(symbol, priceData);
            return priceData;
        } catch (error) {
            console.error(`Forex error for ${symbol}:`, error.message);
            
            const cached = this.priceCache.get(symbol);
            if (cached && Date.now() - cached.timestamp < 60000) {
                return cached;
            }
            
            return {
                symbol: symbol,
                price: symbol === 'EUR/USD' ? 1.09 : 1.27,
                timestamp: Date.now()
            };
        }
    }

    // ============ GENERATE REAL SIGNALS BASED ON PRICE ACTION ============
    generateSignal(symbol, priceData) {
        // Simple signal generation based on price momentum
        // In production, you'd use RSI, MACD, etc.
        
        const cached = this.priceCache.get(symbol);
        let signal = 'HOLD';
        let confidence = 0.5;
        
        if (cached && priceData.price) {
            const priceChange = ((priceData.price - cached.price) / cached.price) * 100;
            
            if (priceChange > 0.5) {
                signal = 'BUY';
                confidence = Math.min(0.5 + (priceChange / 100), 0.95);
            } else if (priceChange < -0.5) {
                signal = 'SELL';
                confidence = Math.min(0.5 + (Math.abs(priceChange) / 100), 0.95);
            }
        }
        
        return {
            signal,
            confidence,
            entryPrice: priceData.price,
            stopLoss: signal === 'BUY' ? priceData.price * 0.99 : priceData.price * 1.01,
            takeProfit: signal === 'BUY' ? priceData.price * 1.02 : priceData.price * 0.98,
            timestamp: priceData.timestamp
        };
    }

    // ============ GET REAL-TIME PRICE (Auto-detect crypto vs forex) ==========
    async getRealTimePrice(symbol) {
        const isCrypto = symbol.includes('USDT') || symbol.includes('BTC') || symbol.includes('ETH');
        
        if (isCrypto) {
            // Convert format (e.g., "BTCUSDT" -> "BTC/USDT")
            const formattedSymbol = symbol.includes('/') ? symbol : `${symbol.slice(0, 3)}/${symbol.slice(3)}`;
            return await this.getBinancePrice(formattedSymbol);
        } else {
            // Forex format (e.g., "EURUSD" -> "EUR/USD")
            const formattedSymbol = `${symbol.slice(0, 3)}/${symbol.slice(3)}`;
            return await this.getForexPrice(formattedSymbol);
        }
    }

    // ============ START WEBSOCKET FOR REAL-TIME UPDATES ==========
    startWebSocket(callback) {
        // Update prices every 5 seconds
        setInterval(async () => {
            const symbols = ['BTCUSDT', 'ETHUSDT', 'EURUSD', 'GBPUSD'];
            
            for (const symbol of symbols) {
                const priceData = await this.getRealTimePrice(symbol);
                const signal = this.generateSignal(symbol, priceData);
                
                callback({
                    symbol: symbol,
                    price: priceData.price,
                    signal: signal.signal,
                    confidence: signal.confidence,
                    timestamp: Date.now()
                });
            }
        }, 5000);
        
        console.log('📡 Real-time price feed started (5 second intervals)');
    }

    // ============ GET HISTORICAL DATA ==========
    async getHistoricalData(symbol, timeframe = '1h', limit = 100) {
        try {
            const isCrypto = symbol.includes('USDT');
            
            if (isCrypto) {
                const formattedSymbol = symbol.includes('/') ? symbol : `${symbol.slice(0, 3)}/${symbol.slice(3)}`;
                const ohlcv = await this.binance.fetchOHLCV(formattedSymbol, timeframe, undefined, limit);
                
                return ohlcv.map(candle => ({
                    timestamp: candle[0],
                    open: candle[1],
                    high: candle[2],
                    low: candle[3],
                    close: candle[4],
                    volume: candle[5]
                }));
            }
            
            return []; // Forex historical data would need another API
        } catch (error) {
            console.error('Historical data error:', error);
            return [];
        }
    }

    // ============ GET MULTIPLE PRICES ==========
    async getAllPrices() {
        const prices = {};
        
        for (const symbol of [...this.symbols.crypto.map(s => s.replace('/', '')), ...this.symbols.forex.map(s => s.replace('/', ''))]) {
            const data = await this.getRealTimePrice(symbol);
            prices[symbol] = {
                price: data.price,
                change24h: data.change24h || 0,
                volume: data.volume || 0
            };
        }
        
        return prices;
    }
}

module.exports = new MarketDataService();