const express = require('express');
const router = express.Router();
const scrapWeightController = require('../controllers/scrapWeight.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

router.use(authenticateToken);

router.get(
  '/availability',
  authorize('inventory.scrap.manage', 'sheet_inventory.view', 'production.cutting.manage', 'jobcards.view'),
  scrapWeightController.getAvailability
);

router.get(
  '/stocks',
  authorize('inventory.scrap.manage', 'sheet_inventory.view'),
  scrapWeightController.listStocks
);

router.get(
  '/ledgers',
  authorize('inventory.scrap.manage', 'sheet_inventory.view'),
  scrapWeightController.listLedgers
);

router.post(
  '/sale',
  authorize('inventory.scrap.manage', 'sheet_inventory.manage'),
  scrapWeightController.recordSaleOrReturn
);

router.post(
  '/adjust',
  authorize('inventory.scrap.manage', 'sheet_inventory.manage'),
  scrapWeightController.manualAdjust
);

module.exports = router;
