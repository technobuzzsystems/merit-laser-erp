const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const JobCardPart = sequelize.define('JobCardPart', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  job_card_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  production_report_id: {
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
  skip_bending: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  nc_file: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  order_no: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  status: {
    type: DataTypes.STRING(30),
    allowNull: false,
    defaultValue: 'Pending',
  },
  cutting_qc_status: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  cutting_qc_reject_reason: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  bending_qc_status: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  bending_qc_reject_reason: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  qc_quality_data: {
    type: DataTypes.JSONB,
    allowNull: true,
  },
  qc_inspection_data: {
    type: DataTypes.JSONB,
    allowNull: true,
  },
  unit_price: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: true,
  },
  charges_amount: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: true,
  },
  tax_invoice_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  billing_status: {
    type: DataTypes.STRING(30),
    allowNull: false,
    defaultValue: 'UNBILLED',
  },
  dispatched_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  completed_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  dispatch_status: {
    type: DataTypes.STRING(30),
    allowNull: true,
  },
  dispatch_user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  dispatch_user: {
    type: DataTypes.STRING(150),
    allowNull: true,
  },
  challan_number: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  challan_date: {
    type: DataTypes.DATEONLY,
    allowNull: true,
  },
  vehicle_number: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  driver_name: {
    type: DataTypes.STRING(150),
    allowNull: true,
  },
  transporter_name: {
    type: DataTypes.STRING(150),
    allowNull: true,
  },
  lr_number: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  challan_remarks: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
}, {
  tableName: 'job_card_parts',
});

module.exports = JobCardPart;
