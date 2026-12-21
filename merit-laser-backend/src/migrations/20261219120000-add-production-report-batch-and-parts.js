'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. Allow batch ProductionReports without a single job_card_id + add Merit Laser summary columns
    await queryInterface.changeColumn('production_reports', 'job_card_id', {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    const prCols = await queryInterface.describeTable('production_reports');
    const prAdditions = {
      order_no: { type: Sequelize.STRING(100), allowNull: true },
      nc_file: { type: Sequelize.STRING(100), allowNull: true },
      machine_code: { type: Sequelize.STRING(100), allowNull: true },
      marking_length_mm: { type: Sequelize.DECIMAL(12, 3), allowNull: true },
      part_weight_kg: { type: Sequelize.DECIMAL(10, 3), allowNull: true },
      left_weight_kg: { type: Sequelize.DECIMAL(10, 3), allowNull: true },
      total_weight_kg: { type: Sequelize.DECIMAL(10, 3), allowNull: true },
      total_placed_parts: { type: Sequelize.INTEGER, allowNull: true },
    };
    for (const [col, def] of Object.entries(prAdditions)) {
      if (!prCols[col]) {
        await queryInterface.addColumn('production_reports', col, def);
      }
    }

    // 2. Add batch/part reference columns on job_cards
    const jcCols = await queryInterface.describeTable('job_cards');
    const jcAdditions = {
      production_report_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'production_reports', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      part_file_name: { type: Sequelize.STRING(150), allowNull: true },
      order_no: { type: Sequelize.STRING(100), allowNull: true },
      nc_file: { type: Sequelize.STRING(100), allowNull: true },
    };
    for (const [col, def] of Object.entries(jcAdditions)) {
      if (!jcCols[col]) {
        await queryInterface.addColumn('job_cards', col, def);
      }
    }

    // 3. Create production_report_parts table for per-part extracted data
    const tables = await queryInterface.showAllTables();
    const tableNames = tables.map((t) => (typeof t === 'string' ? t : t.tableName));
    if (!tableNames.includes('production_report_parts')) {
      await queryInterface.createTable('production_report_parts', {
        id: {
          type: Sequelize.INTEGER,
          autoIncrement: true,
          primaryKey: true,
        },
        production_report_id: {
          type: Sequelize.INTEGER,
          allowNull: false,
          references: { model: 'production_reports', key: 'id' },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        job_card_id: {
          type: Sequelize.INTEGER,
          allowNull: true,
          references: { model: 'job_cards', key: 'id' },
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
        created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
        updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      });
      await queryInterface.addIndex('production_report_parts', ['production_report_id']);
      await queryInterface.addIndex('production_report_parts', ['job_card_id']);
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('production_report_parts');
    for (const col of ['nc_file', 'order_no', 'part_file_name', 'production_report_id']) {
      await queryInterface.removeColumn('job_cards', col);
    }
    for (const col of [
      'total_placed_parts',
      'total_weight_kg',
      'left_weight_kg',
      'part_weight_kg',
      'marking_length_mm',
      'machine_code',
      'nc_file',
      'order_no',
    ]) {
      await queryInterface.removeColumn('production_reports', col);
    }
  },
};
