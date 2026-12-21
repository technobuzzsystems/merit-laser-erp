'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const cols = await queryInterface.describeTable('job_card_parts');
    if (!cols.cutting_qc_reject_reason) {
      await queryInterface.addColumn('job_card_parts', 'cutting_qc_reject_reason', {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }
    if (!cols.bending_qc_reject_reason) {
      await queryInterface.addColumn('job_card_parts', 'bending_qc_reject_reason', {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const cols = await queryInterface.describeTable('job_card_parts');
    if (cols.cutting_qc_reject_reason) {
      await queryInterface.removeColumn('job_card_parts', 'cutting_qc_reject_reason');
    }
    if (cols.bending_qc_reject_reason) {
      await queryInterface.removeColumn('job_card_parts', 'bending_qc_reject_reason');
    }
  },
};
