'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const qcCols = await queryInterface.describeTable('qc_inspections');
    if (!qcCols.job_card_part_id) {
      await queryInterface.addColumn('qc_inspections', 'job_card_part_id', {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'job_card_parts', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      });
      await queryInterface.addIndex('qc_inspections', ['job_card_part_id']);
    }

    const jcpCols = await queryInterface.describeTable('job_card_parts');
    if (!jcpCols.qc_quality_data) {
      await queryInterface.addColumn('job_card_parts', 'qc_quality_data', {
        type: Sequelize.JSONB,
        allowNull: true,
      });
    }
    if (!jcpCols.qc_inspection_data) {
      await queryInterface.addColumn('job_card_parts', 'qc_inspection_data', {
        type: Sequelize.JSONB,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const jcpCols = await queryInterface.describeTable('job_card_parts');
    if (jcpCols.qc_inspection_data) await queryInterface.removeColumn('job_card_parts', 'qc_inspection_data');
    if (jcpCols.qc_quality_data) await queryInterface.removeColumn('job_card_parts', 'qc_quality_data');

    const qcCols = await queryInterface.describeTable('qc_inspections');
    if (qcCols.job_card_part_id) await queryInterface.removeColumn('qc_inspections', 'job_card_part_id');
  },
};
