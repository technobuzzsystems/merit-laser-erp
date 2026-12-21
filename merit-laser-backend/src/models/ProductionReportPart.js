const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const ProductionReportPart = sequelize.define('ProductionReportPart', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  production_report_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  job_card_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  part_index: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1,
  },
  part_file_name: {
    type: DataTypes.STRING(150),
    allowNull: false,
  },
  preview_image_path: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  size_x: {
    type: DataTypes.DECIMAL(10, 3),
    allowNull: true,
  },
  size_y: {
    type: DataTypes.DECIMAL(10, 3),
    allowNull: true,
  },
  material_name: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  thickness_mm: {
    type: DataTypes.DECIMAL(6, 2),
    allowNull: true,
  },
  required_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  placed_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  weight_kg: {
    type: DataTypes.DECIMAL(12, 4),
    allowNull: true,
  },
  cutting_length_mm: {
    type: DataTypes.DECIMAL(12, 3),
    allowNull: true,
  },
  marking_length_mm: {
    type: DataTypes.DECIMAL(12, 3),
    allowNull: true,
  },
  pierces: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  total_process_length_mm: {
    type: DataTypes.DECIMAL(12, 3),
    allowNull: true,
  },
  no_of_bends: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  nc_file: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  order_no: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
}, {
  tableName: 'production_report_parts',
});

module.exports = ProductionReportPart;
