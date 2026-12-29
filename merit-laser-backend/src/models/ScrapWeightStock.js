const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const ScrapWeightStock = sequelize.define('ScrapWeightStock', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  material_name: {
    type: DataTypes.STRING(100),
    allowNull: false,
  },
  thickness_mm: {
    type: DataTypes.DECIMAL(6, 2),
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
  weight_kg: {
    type: DataTypes.DECIMAL(12, 3),
    allowNull: false,
    defaultValue: 0,
  },
  total_in_kg: {
    type: DataTypes.DECIMAL(12, 3),
    allowNull: false,
    defaultValue: 0,
  },
  total_out_kg: {
    type: DataTypes.DECIMAL(12, 3),
    allowNull: false,
    defaultValue: 0,
  },
  remarks: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  created_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  tableName: 'scrap_weight_stocks',
});

module.exports = ScrapWeightStock;
