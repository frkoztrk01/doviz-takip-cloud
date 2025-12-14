const { Sequelize } = require('sequelize');
const path = require('path');
const CurrencyModel = require('./Currency');
const ExchangeRateModel = require('./ExchangeRate');

// SQLite veritabanı yolu
const dbPath = process.env.DB_PATH || path.join(__dirname, '../data/database.sqlite');

// Veritabanı dizinini oluştur (yoksa)
const fs = require('fs');
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: dbPath,
  logging: false,
  define: {
    underscored: true,
    underscoredAll: true
  }
});

const Currency = CurrencyModel(sequelize);
const ExchangeRate = ExchangeRateModel(sequelize);

// İlişkileri tanımla
ExchangeRate.belongsTo(Currency, { 
  as: 'baseCurrency', 
  foreignKey: 'base_currency_id' 
});
ExchangeRate.belongsTo(Currency, { 
  as: 'targetCurrency', 
  foreignKey: 'target_currency_id' 
});

Currency.hasMany(ExchangeRate, { 
  as: 'baseRates', 
  foreignKey: 'base_currency_id' 
});
Currency.hasMany(ExchangeRate, { 
  as: 'targetRates', 
  foreignKey: 'target_currency_id' 
});

// Veritabanını başlat
const initDatabase = async () => {
  try {
    await sequelize.authenticate();
    console.log('SQLite bağlantısı başarılı');
    
    // Tabloları oluştur (sync)
    await sequelize.sync({ alter: true });
    console.log('Veritabanı tabloları hazır');
    
    // Varsayılan para birimlerini ekle
    await seedCurrencies();
    
    return true;
  } catch (error) {
    console.error('Veritabanı bağlantı hatası:', error.message);
    return false;
  }
};

const seedCurrencies = async () => {
  const currencies = [
    { code: 'TRY', name: 'Türk Lirası', symbol: '₺' },
    { code: 'USD', name: 'Amerikan Doları', symbol: '$' },
    { code: 'EUR', name: 'Euro', symbol: '€' },
    { code: 'GBP', name: 'İngiliz Sterlini', symbol: '£' },
    { code: 'JPY', name: 'Japon Yeni', symbol: '¥' },
    { code: 'CHF', name: 'İsviçre Frangı', symbol: 'CHF' },
    { code: 'CAD', name: 'Kanada Doları', symbol: 'C$' },
    { code: 'AUD', name: 'Avustralya Doları', symbol: 'A$' },
    { code: 'CNY', name: 'Çin Yuanı', symbol: '¥' },
    { code: 'RUB', name: 'Rus Rublesi', symbol: '₽' }
  ];

  for (const currency of currencies) {
    await Currency.findOrCreate({
      where: { code: currency.code },
      defaults: currency
    });
  }
};

module.exports = {
  sequelize,
  Currency,
  ExchangeRate,
  initDatabase
};
