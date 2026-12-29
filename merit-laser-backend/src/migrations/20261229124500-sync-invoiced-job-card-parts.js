'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      UPDATE job_card_parts AS p
      SET
        tax_invoice_id = jc.tax_invoice_id,
        billing_status = 'FULLY_INVOICED',
        status = CASE WHEN p.status IN ('Dispatch', 'Completed') THEN p.status ELSE 'Dispatch' END,
        dispatch_status = CASE WHEN p.status IN ('Dispatch', 'Completed') THEN p.dispatch_status ELSE 'ready_for_dispatch' END,
        updated_at = NOW()
      FROM job_cards AS jc
      WHERE p.job_card_id = jc.id
        AND jc.billing_status = 'FULLY_INVOICED'
        AND jc.tax_invoice_id IS NOT NULL
        AND p.tax_invoice_id IS NULL;
    `);
  },

  async down() {
    // Backfill migration is non-destructive; no down action required.
  },
};
