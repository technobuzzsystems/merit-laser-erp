'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const jcpCols = await queryInterface.describeTable('job_card_parts');
    if (!jcpCols.preview_image_path) {
      await queryInterface.addColumn('job_card_parts', 'preview_image_path', {
        type: Sequelize.STRING(500),
        allowNull: true,
      });
    }

    const prpCols = await queryInterface.describeTable('production_report_parts');
    if (!prpCols.preview_image_path) {
      await queryInterface.addColumn('production_report_parts', 'preview_image_path', {
        type: Sequelize.STRING(500),
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const jcpCols = await queryInterface.describeTable('job_card_parts');
    if (jcpCols.preview_image_path) {
      await queryInterface.removeColumn('job_card_parts', 'preview_image_path');
    }
    const prpCols = await queryInterface.describeTable('production_report_parts');
    if (prpCols.preview_image_path) {
      await queryInterface.removeColumn('production_report_parts', 'preview_image_path');
    }
  },
};
