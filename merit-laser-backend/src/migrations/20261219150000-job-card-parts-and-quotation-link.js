'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const jcCols = await queryInterface.describeTable('job_cards');
    if (!jcCols.inquiry_id) {
      await queryInterface.addColumn('job_cards', 'inquiry_id', {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'inquiries', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      });
    }
    if (!jcCols.quotation_id) {
      await queryInterface.addColumn('job_cards', 'quotation_id', {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'quotations', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      });
    }

    const tables = await queryInterface.showAllTables();
    const tableNames = tables.map((table) => (typeof table === 'string' ? table : table.tableName || table.name));
    if (!tableNames.includes('job_card_parts')) {
      await queryInterface.createTable('job_card_parts', {
        id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
        job_card_id: {
          type: Sequelize.INTEGER,
          allowNull: false,
          references: { model: 'job_cards', key: 'id' },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        production_report_id: {
          type: Sequelize.INTEGER,
          allowNull: true,
          references: { model: 'production_reports', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        part_index: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 1 },
        part_file_name: { type: Sequelize.STRING(150), allowNull: false },
        size_x: { type: Sequelize.DECIMAL(10, 3), allowNull: true },
        size_y: { type: Sequelize.DECIMAL(10, 3), allowNull: true },
        material_name: { type: Sequelize.STRING(100), allowNull: true },
        thickness_mm: { type: Sequelize.DECIMAL(6, 2), allowNull: true },
        required_qty: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
        placed_qty: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
        weight_kg: { type: Sequelize.DECIMAL(12, 4), allowNull: true },
        cutting_length_mm: { type: Sequelize.DECIMAL(12, 3), allowNull: true },
        marking_length_mm: { type: Sequelize.DECIMAL(12, 3), allowNull: true },
        pierces: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
        total_process_length_mm: { type: Sequelize.DECIMAL(12, 3), allowNull: true },
        no_of_bends: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
        nc_file: { type: Sequelize.STRING(100), allowNull: true },
        order_no: { type: Sequelize.STRING(100), allowNull: true },
        status: { type: Sequelize.STRING(30), allowNull: false, defaultValue: 'Pending' },
        cutting_qc_status: { type: Sequelize.STRING(20), allowNull: true },
        bending_qc_status: { type: Sequelize.STRING(20), allowNull: true },
        unit_price: { type: Sequelize.DECIMAL(12, 2), allowNull: true },
        charges_amount: { type: Sequelize.DECIMAL(12, 2), allowNull: true },
        tax_invoice_id: { type: Sequelize.INTEGER, allowNull: true },
        billing_status: { type: Sequelize.STRING(30), allowNull: false, defaultValue: 'UNBILLED' },
        dispatched_at: { type: Sequelize.DATE, allowNull: true },
        completed_at: { type: Sequelize.DATE, allowNull: true },
        created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
        updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      });
      await queryInterface.addIndex('job_card_parts', ['job_card_id']);
      await queryInterface.addIndex('job_card_parts', ['part_file_name']);
      await queryInterface.addIndex('job_card_parts', ['status']);
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('job_card_parts');
    const jcCols = await queryInterface.describeTable('job_cards');
    if (jcCols.quotation_id) await queryInterface.removeColumn('job_cards', 'quotation_id');
    if (jcCols.inquiry_id) await queryInterface.removeColumn('job_cards', 'inquiry_id');
  },
};
