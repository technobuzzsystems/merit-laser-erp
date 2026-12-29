'use strict';

const DEFAULT_PROCESSES = [
  'Packaging',
  'Delivery',
  'Finishing',
  'Loading/Unloading',
  'Tapping',
  'CSK',
  'Powder Coating',
  'Buffing',
  'Deburring',
];

const FLOW_PERMISSION = {
  module: 'Production',
  name: 'Change Part Flow',
  permission_code: 'production.part_flow.manage',
  description: 'Configure part-wise production workflow and add custom processes',
};

const ROLE_NAMES = ['Admin', 'Designer', 'Cutting QC Inspector', 'Bending QC Inspector'];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    await queryInterface.createTable('process_masters', {
      id: {
        type: Sequelize.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      name: {
        type: Sequelize.STRING(100),
        allowNull: false,
        unique: true,
      },
      default_rate: {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0,
      },
      rate_type: {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: 'per_unit',
      },
      is_system: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      is_active: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      created_by: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });

    await queryInterface.bulkInsert(
      'process_masters',
      DEFAULT_PROCESSES.map((name) => ({
        name,
        default_rate: 0,
        rate_type: 'per_unit',
        is_system: true,
        is_active: true,
        created_at: now,
        updated_at: now,
      }))
    );

    await queryInterface.createTable('job_card_part_processes', {
      id: {
        type: Sequelize.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      job_card_part_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'job_card_parts',
          key: 'id',
        },
        onDelete: 'CASCADE',
      },
      process_master_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'process_masters',
          key: 'id',
        },
        onDelete: 'SET NULL',
      },
      process_name: {
        type: Sequelize.STRING(100),
        allowNull: false,
      },
      sequence_order: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 1,
      },
      status: {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: 'Pending',
      },
      rate: {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0,
      },
      rate_type: {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: 'per_unit',
      },
      amount: {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0,
      },
      started_at: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      completed_at: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      completed_by: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      remarks: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });

    await queryInterface.addIndex('job_card_part_processes', ['job_card_part_id', 'sequence_order']);

    const quotationTable = await queryInterface.describeTable('quotations');
    if (!quotationTable.adjustment_amount) {
      await queryInterface.addColumn('quotations', 'adjustment_amount', {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0,
      });
    }
    if (!quotationTable.adjustment_reason) {
      await queryInterface.addColumn('quotations', 'adjustment_reason', {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }

    const [existingPerm] = await queryInterface.sequelize.query(
      `SELECT id FROM permissions WHERE permission_code = :code LIMIT 1`,
      {
        replacements: { code: FLOW_PERMISSION.permission_code },
        type: Sequelize.QueryTypes.SELECT,
      }
    );

    let permissionId = existingPerm?.id;
    if (!permissionId) {
      await queryInterface.bulkInsert('permissions', [{
        ...FLOW_PERMISSION,
        status: 'Active',
        is_system_permission: true,
        created_at: now,
        updated_at: now,
      }]);

      const [createdPerm] = await queryInterface.sequelize.query(
        `SELECT id FROM permissions WHERE permission_code = :code LIMIT 1`,
        {
          replacements: { code: FLOW_PERMISSION.permission_code },
          type: Sequelize.QueryTypes.SELECT,
        }
      );
      permissionId = createdPerm?.id;
    }

    if (!permissionId) return;

    for (const roleName of ROLE_NAMES) {
      const [role] = await queryInterface.sequelize.query(
        `SELECT id FROM roles WHERE name = :name LIMIT 1`,
        {
          replacements: { name: roleName },
          type: Sequelize.QueryTypes.SELECT,
        }
      );
      if (!role?.id) continue;

      const [existingLink] = await queryInterface.sequelize.query(
        `SELECT id FROM role_permissions WHERE role_id = :roleId AND permission_id = :permissionId LIMIT 1`,
        {
          replacements: { roleId: role.id, permissionId },
          type: Sequelize.QueryTypes.SELECT,
        }
      );
      if (!existingLink?.id) {
        await queryInterface.bulkInsert('role_permissions', [{
          role_id: role.id,
          permission_id: permissionId,
          created_at: now,
          updated_at: now,
        }]);
      }
    }
  },

  async down(queryInterface, Sequelize) {
    const [perm] = await queryInterface.sequelize.query(
      `SELECT id FROM permissions WHERE permission_code = :code LIMIT 1`,
      {
        replacements: { code: FLOW_PERMISSION.permission_code },
        type: Sequelize.QueryTypes.SELECT,
      }
    );
    if (perm?.id) {
      await queryInterface.bulkDelete('role_permissions', { permission_id: perm.id });
      await queryInterface.bulkDelete('permissions', { id: perm.id });
    }

    const quotationTable = await queryInterface.describeTable('quotations');
    if (quotationTable.adjustment_reason) {
      await queryInterface.removeColumn('quotations', 'adjustment_reason');
    }
    if (quotationTable.adjustment_amount) {
      await queryInterface.removeColumn('quotations', 'adjustment_amount');
    }

    await queryInterface.dropTable('job_card_part_processes');
    await queryInterface.dropTable('process_masters');
  },
};
