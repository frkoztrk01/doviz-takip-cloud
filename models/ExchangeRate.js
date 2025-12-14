const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const ExchangeRate = sequelize.define('ExchangeRate', {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    base_currency_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'currencies',
        key: 'id'
      },
      comment: 'Baz para birimi (örn: TRY)'
    },
    target_currency_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'currencies',
        key: 'id'
      },
      comment: 'Hedef para birimi (örn: USD)'
    },
    rate: {
      type: DataTypes.DECIMAL(18, 6),
      allowNull: false,
      comment: 'Döviz kuru (1 baseCurrency = rate targetCurrency)'
    },
    date: {
      type: DataTypes.DATEONLY,
      allowNull: false,
      defaultValue: DataTypes.NOW,
      comment: 'Kur tarihi'
    }
  }, {
    tableName: 'exchange_rates',
    timestamps: true,
    underscored: true,
    indexes: [
      {
        unique: true,
        fields: ['base_currency_id', 'target_currency_id', 'date'],
        name: 'unique_rate_per_day'
      },
      {
        fields: ['date'],
        name: 'idx_date'
      },
      {
        fields: ['base_currency_id'],
        name: 'idx_base_currency'
      },
      {
        fields: ['target_currency_id'],
        name: 'idx_target_currency'
      }
    ]
  });

  return ExchangeRate;
};
