const scrapWeightService = require('../services/scrapWeight.service');

exports.listStocks = async (req, res, next) => {
  try {
    const result = await scrapWeightService.listStocks({
      ownership_type: req.query.ownership_type,
      search: req.query.search,
      customer_id: req.query.customer_id,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

exports.getAvailability = async (req, res, next) => {
  try {
    const result = await scrapWeightService.getAvailability({
      material_name: req.query.material_name,
      thickness_mm: req.query.thickness_mm,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

exports.listLedgers = async (req, res, next) => {
  try {
    const result = await scrapWeightService.listLedgers({
      ownership_type: req.query.ownership_type,
      transaction_type: req.query.transaction_type,
      source_type: req.query.source_type,
      customer_id: req.query.customer_id,
      stock_id: req.query.stock_id,
      search: req.query.search,
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

exports.recordSaleOrReturn = async (req, res, next) => {
  try {
    const result = await scrapWeightService.recordSaleOrReturn({
      ...req.body,
      created_by: req.user?.id,
    });
    res.status(201).json({
      success: true,
      message: req.body.action_type === 'returned_to_customer'
        ? 'Customer scrap return recorded successfully'
        : 'Scrap sale recorded successfully',
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

exports.manualAdjust = async (req, res, next) => {
  try {
    const result = await scrapWeightService.manualAdjust({
      ...req.body,
      created_by: req.user?.id,
    });
    res.status(201).json({
      success: true,
      message: 'Scrap stock updated successfully',
      data: result,
    });
  } catch (err) {
    next(err);
  }
};
