const express = require('express');
const axios = require('axios');
const { Currency, ExchangeRate, initDatabase, sequelize } = require('./models');
const app = express();
const port = 3000;

let dbConnected = false;

// Veritabanı bağlantısını başlat
initDatabase().then(connected => {
  dbConnected = connected;
  if (connected) {
    console.log('Veritabanı hazır');
  }
});

// CORS headers ekle
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

// Static dosyaları serve et (Frontend)
app.use(express.static('public'));

// Health check endpoint
app.get('/health', async (req, res) => {
    const health = {
        status: 'ok',
        database: dbConnected ? 'connected' : 'disconnected',
        timestamp: new Date().toISOString()
    };
    res.status(dbConnected ? 200 : 503).json(health);
});

// Ana döviz kurları endpoint'i
app.get('/rates', async (req, res) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type');
    
    try {
        if (!dbConnected) {
            return res.status(503).json({ error: 'Veritabanı bağlantısı yok' });
        }

        // TRY para birimini bul
        const tryCurrency = await Currency.findOne({ where: { code: 'TRY' } });
        if (!tryCurrency) {
            return res.status(500).json({ error: 'TRY para birimi bulunamadı' });
        }

        // Bugünün tarihi
        const today = new Date().toISOString().split('T')[0];

        // Veritabanında bugünün verilerini kontrol et
        const todayRates = await ExchangeRate.findAll({
            where: {
                base_currency_id: tryCurrency.id,
                date: today
            },
            include: [
                {
                    model: Currency,
                    as: 'targetCurrency',
                    attributes: ['code', 'name', 'symbol']
                }
            ]
        });

        // Eğer bugünün verileri varsa ve yeterli sayıda ise, veritabanından döndür
        if (todayRates.length > 0) {
            const rates = {};
            todayRates.forEach(rate => {
                rates[rate.targetCurrency.code] = parseFloat(rate.rate);
            });
            
            return res.json({ 
                source: 'Database (Veritabanı)', 
                latency: 'Low',
                data: {
                    base: 'TRY',
                    date: today,
                    rates: rates
                }
            });
        }

        // Veritabanında veri yoksa, dış API'den çek
        const response = await axios.get('https://api.exchangerate-api.com/v4/latest/TRY', {
            timeout: 5000
        });
        
        const ratesData = response.data;
        const rates = ratesData.rates || {};

        // Tüm para birimlerini al veya oluştur
        const currencyMap = {};
        for (const [code, rate] of Object.entries(rates)) {
            const [currency] = await Currency.findOrCreate({
                where: { code: code },
                defaults: {
                    code: code,
                    name: code,
                    symbol: code
                }
            });
            currencyMap[code] = currency;
        }

        // Veritabanına kaydet
        const exchangeRates = [];
        for (const [code, rate] of Object.entries(rates)) {
            const targetCurrency = currencyMap[code];
            if (targetCurrency) {
                exchangeRates.push({
                    base_currency_id: tryCurrency.id,
                    target_currency_id: targetCurrency.id,
                    rate: rate,
                    date: today
                });
            }
        }

        // Toplu insert (upsert - eğer varsa güncelle, yoksa ekle)
        for (const rateData of exchangeRates) {
            const [rate, created] = await ExchangeRate.findOrCreate({
                where: {
                    base_currency_id: rateData.base_currency_id,
                    target_currency_id: rateData.target_currency_id,
                    date: rateData.date
                },
                defaults: rateData
            });
            
            // Eğer kayıt zaten varsa, rate'i güncelle
            if (!created) {
                await rate.update({ rate: rateData.rate });
            }
        }
        
        return res.json({ 
            source: 'External API (Dış Kaynak)', 
            latency: 'High',
            data: {
                base: 'TRY',
                date: today,
                rates: rates
            }
        });

    } catch (e) {
        console.error('API hatası:', e.message);
        res.status(500).json({ error: e.message });
    }
});

// Geçmiş veriler endpoint'i (veritabanından)
app.get('/rates/history/:currency', async (req, res) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type');
    
    try {
        if (!dbConnected) {
            return res.status(503).json({ error: 'Veritabanı bağlantısı yok' });
        }

        const { currency } = req.params;
        const currencyCode = currency.toUpperCase();

        // Para birimlerini bul
        const tryCurrency = await Currency.findOne({ where: { code: 'TRY' } });
        const targetCurrency = await Currency.findOne({ where: { code: currencyCode } });

        if (!tryCurrency || !targetCurrency) {
            return res.status(404).json({ error: 'Para birimi bulunamadı' });
        }

        // Mevcut kur
        const today = new Date().toISOString().split('T')[0];
        const currentRateRecord = await ExchangeRate.findOne({
            where: {
                base_currency_id: tryCurrency.id,
                target_currency_id: targetCurrency.id,
                date: today
            }
        });

        const currentRate = currentRateRecord ? parseFloat(currentRateRecord.rate) : 1;

        // Geçmiş verileri çek
        const generateHistory = async (days) => {
            const history = [];
            const endDate = new Date();
            const startDate = new Date();
            startDate.setDate(startDate.getDate() - days);

            // Veritabanından verileri çek
            const rates = await ExchangeRate.findAll({
                where: {
                    base_currency_id: tryCurrency.id,
                    target_currency_id: targetCurrency.id,
                    date: {
                        [sequelize.Op.between]: [startDate.toISOString().split('T')[0], endDate.toISOString().split('T')[0]]
                    }
                },
                order: [['date', 'ASC']]
            });

            // Tarih aralığındaki tüm günleri doldur
            for (let i = 0; i <= days; i++) {
                const date = new Date(startDate);
                date.setDate(date.getDate() + i);
                const dateStr = date.toISOString().split('T')[0];
                
                // Veritabanında bu tarih için veri var mı?
                const rateRecord = rates.find(r => r.date.toISOString().split('T')[0] === dateStr);
                
                if (rateRecord) {
                    history.push({
                        date: dateStr,
                        rate: parseFloat(rateRecord.rate)
                    });
                } else {
                    // Veri yoksa, en yakın tarihteki veriyi kullan veya interpolasyon yap
                    const nearestRate = rates.find(r => 
                        new Date(r.date) <= date
                    ) || rates[0];
                    
                    if (nearestRate) {
                        history.push({
                            date: dateStr,
                            rate: parseFloat(nearestRate.rate)
                        });
                    } else {
                        // Hiç veri yoksa, mevcut kuru kullan
                        history.push({
                            date: dateStr,
                            rate: currentRate
                        });
                    }
                }
            }

            return history;
        };
        
        const history = {
            currency: currencyCode,
            current: currentRate,
            periods: {
                day: await generateHistory(1),
                week: await generateHistory(7),
                month: await generateHistory(30),
                year: await generateHistory(365)
            }
        };
        
        res.json(history);
    } catch (e) {
        console.error('Geçmiş veri hatası:', e.message);
        res.status(500).json({ error: e.message });
    }
});

const server = app.listen(port, () => {
    console.log(`Finans Servisi ${port} portunda aktif.`);
});

// Graceful shutdown
process.on('SIGTERM', async () => {
    console.log('SIGTERM sinyali alındı, kapatılıyor...');
    server.close(async () => {
        console.log('HTTP sunucusu kapatıldı');
        if (dbConnected) {
            await sequelize.close();
            console.log('Veritabanı bağlantısı kapatıldı');
        }
        process.exit(0);
    });
});

process.on('SIGINT', async () => {
    console.log('SIGINT sinyali alındı, kapatılıyor...');
    server.close(async () => {
        console.log('HTTP sunucusu kapatıldı');
        if (dbConnected) {
            await sequelize.close();
            console.log('Veritabanı bağlantısı kapatıldı');
        }
        process.exit(0);
    });
});
