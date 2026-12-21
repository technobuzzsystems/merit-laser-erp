'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const cols = await queryInterface.describeTable('job_card_parts');
    const additions = {
      dispatch_status: { type: Sequelize.STRING(30), allowNull: true },
      dispatch_user_id: { type: Sequelize.INTEGER, allowNull: true },
      dispatch_user: { type: Sequelize.STRING(150), allowNull: true },
      challan_number: { type: Sequelize.STRING(100), allowNull: true },
      challan_date: { type: Sequelize.DATEONLY, allowNull: true },
      vehicle_number: { type: Sequelize.STRING(100), allowNull: true },
      driver_name: { type: Sequelize.STRING(150), allowNull: true },
      transporter_name: { type: Sequelize.STRING(150), allowNull: true },
      lr_number: { type: Sequelize.STRING(100), allowNull: true },
      challan_remarks: { type: Sequelize.TEXT, allowNull: true },
    };
    for (const [name, def] of Object.entries(additions)) {
      if (!cols[name]) {
        await queryInterface.addColumn('job_card_parts', name, def);
      }
    }
  },

  async down(queryInterface) {
    const cols = await queryInterface.describeTable('job_card_parts');
    for (const name of [
      'challan_remarks',
      'lr_number',
      'transporter_name',
      'driver_name',
      'vehicle_number',
      'challan_date',
      'challan_number',
      'dispatch_user',
      'dispatch_user_id',
      'dispatch_status',
    ]) {
      if (cols[name]) await queryInterface.removeColumn('job_card_parts', name);
    }
  },
};
