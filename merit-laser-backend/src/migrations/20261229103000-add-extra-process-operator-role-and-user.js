'use strict';

const bcrypt = require('bcryptjs');

const EXTRA_PERMISSIONS = [
  {
    module: 'Production',
    name: 'View Extra Processes',
    permission_code: 'production.extra_processes.view',
    description: 'View parts in secondary/custom production processes',
  },
  {
    module: 'Production',
    name: 'Manage Extra Processes',
    permission_code: 'production.extra_processes.manage',
    description: 'Start and complete secondary/custom production processes',
  },
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();
    const permissionIds = new Map();

    for (const perm of EXTRA_PERMISSIONS) {
      const [existing] = await queryInterface.sequelize.query(
        `SELECT id FROM permissions WHERE permission_code = :code LIMIT 1`,
        { replacements: { code: perm.permission_code }, type: Sequelize.QueryTypes.SELECT }
      );
      let permId = existing?.id;
      if (!permId) {
        await queryInterface.bulkInsert('permissions', [{
          ...perm,
          status: 'Active',
          is_system_permission: true,
          created_at: now,
          updated_at: now,
        }]);
        const [created] = await queryInterface.sequelize.query(
          `SELECT id FROM permissions WHERE permission_code = :code LIMIT 1`,
          { replacements: { code: perm.permission_code }, type: Sequelize.QueryTypes.SELECT }
        );
        permId = created?.id;
      }
      if (permId) permissionIds.set(perm.permission_code, permId);
    }

    const [jobViewPerm] = await queryInterface.sequelize.query(
      `SELECT id FROM permissions WHERE permission_code = 'jobcards.view' LIMIT 1`,
      { type: Sequelize.QueryTypes.SELECT }
    );
    if (jobViewPerm?.id) permissionIds.set('jobcards.view', jobViewPerm.id);

    const [adminRole] = await queryInterface.sequelize.query(
      `SELECT id FROM roles WHERE name = 'Admin' LIMIT 1`,
      { type: Sequelize.QueryTypes.SELECT }
    );
    if (adminRole?.id) {
      for (const code of ['production.extra_processes.view', 'production.extra_processes.manage']) {
        const permId = permissionIds.get(code);
        if (!permId) continue;
        const [link] = await queryInterface.sequelize.query(
          `SELECT id FROM role_permissions WHERE role_id = :roleId AND permission_id = :permId LIMIT 1`,
          { replacements: { roleId: adminRole.id, permId }, type: Sequelize.QueryTypes.SELECT }
        );
        if (!link?.id) {
          await queryInterface.bulkInsert('role_permissions', [{
            role_id: adminRole.id,
            permission_id: permId,
            created_at: now,
            updated_at: now,
          }]);
        }
      }
    }

    const [existingRole] = await queryInterface.sequelize.query(
      `SELECT id FROM roles WHERE name = 'Extra Process Operator' LIMIT 1`,
      { type: Sequelize.QueryTypes.SELECT }
    );
    let extraRoleId = existingRole?.id;
    if (!extraRoleId) {
      await queryInterface.bulkInsert('roles', [{
        name: 'Extra Process Operator',
        role_code: 'EXTRA_PROCESS_OPERATOR',
        description: 'Handles secondary and custom part processes (Tapping, CSK, Powder Coating, Packaging, etc.)',
        status: 'Active',
        is_system_role: true,
        created_at: now,
        updated_at: now,
      }]);
      const [createdRole] = await queryInterface.sequelize.query(
        `SELECT id FROM roles WHERE name = 'Extra Process Operator' LIMIT 1`,
        { type: Sequelize.QueryTypes.SELECT }
      );
      extraRoleId = createdRole?.id;
    }

    if (extraRoleId) {
      for (const code of ['production.extra_processes.view', 'production.extra_processes.manage', 'jobcards.view']) {
        const permId = permissionIds.get(code);
        if (!permId) continue;
        const [link] = await queryInterface.sequelize.query(
          `SELECT id FROM role_permissions WHERE role_id = :roleId AND permission_id = :permId LIMIT 1`,
          { replacements: { roleId: extraRoleId, permId }, type: Sequelize.QueryTypes.SELECT }
        );
        if (!link?.id) {
          await queryInterface.bulkInsert('role_permissions', [{
            role_id: extraRoleId,
            permission_id: permId,
            created_at: now,
            updated_at: now,
          }]);
        }
      }

      const [existingUser] = await queryInterface.sequelize.query(
        `SELECT id FROM users WHERE username = 'extra_operator' LIMIT 1`,
        { type: Sequelize.QueryTypes.SELECT }
      );
      if (!existingUser?.id) {
        const passwordHash = await bcrypt.hash('extra123', 10);
        await queryInterface.bulkInsert('users', [{
          user_code: 'USR-EXTRA',
          full_name: 'Extra Process Operator',
          username: 'extra_operator',
          email: 'extra.operator@meritlaser.local',
          password_hash: passwordHash,
          role: 'Extra Process Operator',
          role_id: extraRoleId,
          status: 'Active',
          failed_login_attempts: 0,
          created_at: now,
          updated_at: now,
        }]);
      }
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete('users', { username: 'extra_operator' });
    const [role] = await queryInterface.sequelize.query(
      `SELECT id FROM roles WHERE name = 'Extra Process Operator' LIMIT 1`,
      { type: Sequelize.QueryTypes.SELECT }
    );
    if (role?.id) {
      await queryInterface.bulkDelete('role_permissions', { role_id: role.id });
      await queryInterface.bulkDelete('roles', { id: role.id });
    }
    for (const perm of EXTRA_PERMISSIONS) {
      const [row] = await queryInterface.sequelize.query(
        `SELECT id FROM permissions WHERE permission_code = :code LIMIT 1`,
        { replacements: { code: perm.permission_code }, type: Sequelize.QueryTypes.SELECT }
      );
      if (row?.id) {
        await queryInterface.bulkDelete('role_permissions', { permission_id: row.id });
        await queryInterface.bulkDelete('permissions', { id: row.id });
      }
    }
  },
};
