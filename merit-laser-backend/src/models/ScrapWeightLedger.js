const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const ScrapWeightLedger = sequelize.define('ScrapWeightLedger', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  scrap_weight_stock_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  ownership_type: {
    type: DataTypes.STRING(20),
    allowNull: false,
    defaultValue: 'company',
    validate: {
      isIn: [['company', 'customer']],
    },
  },
  customer_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  transaction_type: {
    type: DataTypes.STRING(10),
    allowNull: false,
    validate: {
      isIn: [['IN', 'OUT']],
    },
  },
  source_type: {
    type: DataTypes.STRING(40),
    allowNull: false,
  },
  weight_kg: {
    type: DataTypes.DECIMAL(12, 3),
    allowNull: false,
  },
  rate_per_kg: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: true,
  },
  total_amount: {
    type: DataTypes.DECIMAL(14, 2),
    allowNull: true,
  },
  buyer_name: {
    type: DataTypes.STRING(150),
    allowNull: true,
  },
  job_card_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  job_number: {
    type: DataTypes.STRING(60),
    allowNull: true,
  },
  reference_no: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  transaction_date: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW,
  },
  remarks: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  is_reversed: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  created_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  tableName: 'scrap_weight_ledgers',
});

module.exports = ScrapWeightLedger;
