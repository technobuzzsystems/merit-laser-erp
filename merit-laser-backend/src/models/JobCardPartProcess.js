const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const JobCardPartProcess = sequelize.define('JobCardPartProcess', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  job_card_part_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  process_master_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  process_name: {
    type: DataTypes.STRING(100),
    allowNull: false,
  },
  sequence_order: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1,
  },
  status: {
    type: DataTypes.STRING(20),
    allowNull: false,
    defaultValue: 'Pending',
  },
  rate: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: false,
    defaultValue: 0,
  },
  rate_type: {
    type: DataTypes.STRING(20),
    allowNull: false,
    defaultValue: 'per_unit',
  },
  amount: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: false,
    defaultValue: 0,
  },
  started_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  completed_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  completed_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  remarks: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
}, {
  tableName: 'job_card_part_processes',
  underscored: true,
});

module.exports = JobCardPartProcess;
