'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('job_card_parts');
    if (!table.skip_bending) {
      await queryInterface.addColumn('job_card_parts', 'skip_bending', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
  },

  async down(queryInterface) {
    const table = await queryInterface.describeTable('job_card_parts');
    if (table.skip_bending) {
      await queryInterface.removeColumn('job_card_parts', 'skip_bending');
    }
  },
};
