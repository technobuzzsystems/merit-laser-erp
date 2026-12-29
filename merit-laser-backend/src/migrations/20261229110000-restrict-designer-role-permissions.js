'use strict';

const REMOVED_DESIGNER_PERMISSIONS = [
  'production.pending.view',
  'production.pending.manage',
  'production.cutting.view',
  'production.cutting.manage',
  'production.cutting_qc.view',
  'production.cutting_qc.manage',
  'production.bending.view',
  'production.bending.manage',
  'production.bending_qc.view',
  'production.bending_qc.manage',
  'production.charges.view',
  'production.charges.manage',
  'production.invoicing.view',
  'production.invoicing.manage',
  'production.dispatch.view',
  'production.dispatch.manage',
  'production.dispatch.assign',
  'production.completed.view',
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const [designerRole] = await queryInterface.sequelize.query(
      `SELECT id FROM roles WHERE name = 'Designer' LIMIT 1`,
      { type: Sequelize.QueryTypes.SELECT }
    );
    if (!designerRole?.id) return;

    const perms = await queryInterface.sequelize.query(
      `SELECT id FROM permissions WHERE permission_code IN (:codes)`,
      {
        replacements: { codes: REMOVED_DESIGNER_PERMISSIONS },
        type: Sequelize.QueryTypes.SELECT,
      }
    );
    const permIds = perms.map((p) => p.id);
    if (!permIds.length) return;

    await queryInterface.bulkDelete('role_permissions', {
      role_id: designerRole.id,
      permission_id: { [Sequelize.Op.in]: permIds },
    });
  },

  async down(queryInterface, Sequelize) {
    const now = new Date();
    const [designerRole] = await queryInterface.sequelize.query(
      `SELECT id FROM roles WHERE name = 'Designer' LIMIT 1`,
      { type: Sequelize.QueryTypes.SELECT }
    );
    if (!designerRole?.id) return;

    const perms = await queryInterface.sequelize.query(
      `SELECT id FROM permissions WHERE permission_code IN (:codes)`,
      {
        replacements: { codes: REMOVED_DESIGNER_PERMISSIONS },
        type: Sequelize.QueryTypes.SELECT,
      }
    );

    for (const perm of perms) {
      const [existing] = await queryInterface.sequelize.query(
        `SELECT id FROM role_permissions WHERE role_id = :roleId AND permission_id = :permId LIMIT 1`,
        {
          replacements: { roleId: designerRole.id, permId: perm.id },
          type: Sequelize.QueryTypes.SELECT,
        }
      );
      if (!existing?.id) {
        await queryInterface.bulkInsert('role_permissions', [{
          role_id: designerRole.id,
          permission_id: perm.id,
          created_at: now,
          updated_at: now,
        }]);
      }
    }
  },
};
