const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const Currency = sequelize.define('Currency', {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    code: {
      type: DataTypes.STRING(3),
      allowNull: false,
      unique: true,
      comment: 'Para birimi kodu (USD, EUR, TRY vb.)'
    },
    name: {
      type: DataTypes.STRING(100),
      allowNull: false,
      comment: 'Para birimi adı'
    },
    symbol: {
      type: DataTypes.STRING(10),
      allowNull: true,
      comment: 'Para birimi sembolü'
    }
  }, {
    tableName: 'currencies',
    timestamps: true,
    underscored: true
  });

  return Currency;
};
