const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const ProcessMaster = sequelize.define('ProcessMaster', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  name: {
    type: DataTypes.STRING(100),
    allowNull: false,
    unique: true,
  },
  default_rate: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: false,
    defaultValue: 0,
  },
  rate_type: {
    type: DataTypes.STRING(20),
    allowNull: false,
    defaultValue: 'per_unit',
  },
  is_system: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  is_active: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true,
  },
  created_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  tableName: 'process_masters',
  underscored: true,
});

module.exports = ProcessMaster;
