'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    const existingTables = await queryInterface.showAllTables();
    const hasTable = (name) => existingTables.map((t) => (typeof t === 'string' ? t : t.tableName)).includes(name);

    if (!hasTable('scrap_weight_stocks')) {
      await queryInterface.createTable('scrap_weight_stocks', {
      id: {
        type: Sequelize.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      material_name: {
        type: Sequelize.STRING(100),
        allowNull: false,
      },
      thickness_mm: {
        type: Sequelize.DECIMAL(6, 2),
        allowNull: false,
      },
      ownership_type: {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: 'company',
      },
      customer_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'customers',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      weight_kg: {
        type: Sequelize.DECIMAL(12, 3),
        allowNull: false,
        defaultValue: 0,
      },
      total_in_kg: {
        type: Sequelize.DECIMAL(12, 3),
        allowNull: false,
        defaultValue: 0,
      },
      total_out_kg: {
        type: Sequelize.DECIMAL(12, 3),
        allowNull: false,
        defaultValue: 0,
      },
      remarks: {
        type: Sequelize.STRING(500),
        allowNull: true,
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

      await queryInterface.addIndex(
        'scrap_weight_stocks',
        ['material_name', 'thickness_mm', 'ownership_type', 'customer_id'],
        { name: 'scrap_weight_stocks_lookup_idx' }
      );
    }

    if (!hasTable('scrap_weight_ledgers')) {
      await queryInterface.createTable('scrap_weight_ledgers', {
      id: {
        type: Sequelize.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      scrap_weight_stock_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'scrap_weight_stocks',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      ownership_type: {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: 'company',
      },
      customer_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'customers',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      transaction_type: {
        type: Sequelize.STRING(10),
        allowNull: false,
      },
      source_type: {
        type: Sequelize.STRING(40),
        allowNull: false,
      },
      weight_kg: {
        type: Sequelize.DECIMAL(12, 3),
        allowNull: false,
      },
      rate_per_kg: {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: true,
      },
      total_amount: {
        type: Sequelize.DECIMAL(14, 2),
        allowNull: true,
      },
      buyer_name: {
        type: Sequelize.STRING(150),
        allowNull: true,
      },
      job_card_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      job_number: {
        type: Sequelize.STRING(60),
        allowNull: true,
      },
      reference_no: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      transaction_date: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      remarks: {
        type: Sequelize.STRING(500),
        allowNull: true,
      },
      is_reversed: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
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

    await queryInterface.addIndex('scrap_weight_ledgers', ['scrap_weight_stock_id'], {
      name: 'scrap_weight_ledgers_stock_idx',
    });
    await queryInterface.addIndex('scrap_weight_ledgers', ['job_card_id'], {
      name: 'scrap_weight_ledgers_job_card_idx',
    });
    await queryInterface.addIndex('scrap_weight_ledgers', ['ownership_type', 'customer_id'], {
      name: 'scrap_weight_ledgers_owner_idx',
    });
    }

    const reportCols = await queryInterface.describeTable('production_reports');
    if (!reportCols.part_weight_kg) {
      await queryInterface.addColumn('production_reports', 'part_weight_kg', {
        type: Sequelize.DECIMAL(10, 3),
        allowNull: true,
      });
    }
    if (!reportCols.total_weight_kg) {
      await queryInterface.addColumn('production_reports', 'total_weight_kg', {
        type: Sequelize.DECIMAL(10, 3),
        allowNull: true,
      });
    }

    // Seed Scrap Management permission
    const [existingPerm] = await queryInterface.sequelize.query(
      `SELECT id FROM permissions WHERE permission_code = 'inventory.scrap.manage' LIMIT 1`,
      { type: Sequelize.QueryTypes.SELECT }
    );

    let permissionId = existingPerm?.id;
    if (!permissionId) {
      await queryInterface.bulkInsert('permissions', [{
        module: 'Inventory',
        name: 'Manage Scrap Stock',
        permission_code: 'inventory.scrap.manage',
        description: 'View scrap stock, customer scrap, reuse scrap, and record scrap sales',
        created_at: now,
        updated_at: now,
      }]);
      const [insertedPerm] = await queryInterface.sequelize.query(
        `SELECT id FROM permissions WHERE permission_code = 'inventory.scrap.manage' LIMIT 1`,
        { type: Sequelize.QueryTypes.SELECT }
      );
      permissionId = insertedPerm?.id;
    }

    if (permissionId) {
      const roles = await queryInterface.sequelize.query(
        `SELECT id, name FROM roles WHERE name IN ('Admin', 'Supervisor', 'Cutting Operator', 'Accountant')`,
        { type: Sequelize.QueryTypes.SELECT }
      );
      for (const role of roles) {
        const [exists] = await queryInterface.sequelize.query(
          `SELECT id FROM role_permissions WHERE role_id = :roleId AND permission_id = :permId LIMIT 1`,
          { replacements: { roleId: role.id, permId: permissionId }, type: Sequelize.QueryTypes.SELECT }
        );
        if (!exists) {
          await queryInterface.bulkInsert('role_permissions', [{
            role_id: role.id,
            permission_id: permissionId,
            created_at: now,
            updated_at: now,
          }]);
        }
      }
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('scrap_weight_ledgers');
    await queryInterface.dropTable('scrap_weight_stocks');

    const reportCols = await queryInterface.describeTable('production_reports');
    if (reportCols.part_weight_kg) {
      await queryInterface.removeColumn('production_reports', 'part_weight_kg');
    }
    if (reportCols.total_weight_kg) {
      await queryInterface.removeColumn('production_reports', 'total_weight_kg');
    }
  },
};
