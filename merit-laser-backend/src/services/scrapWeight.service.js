const { Op } = require('sequelize');
const {
  ScrapWeightStock,
  ScrapWeightLedger,
  ProductionReport,
  Customer,
  User,
  sequelize,
} = require('../models');

function normalizeMaterialName(name) {
  return String(name || 'Unknown').trim();
}

function normalizeThickness(value) {
  const num = parseFloat(String(value || '0').replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(num) || num < 0) return 0;
  return Number(num.toFixed(2));
}

function toKg(value) {
  const num = parseFloat(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Number(num.toFixed(3));
}

async function getOrCreateStock({
  material_name,
  thickness_mm,
  ownership_type = 'company',
  customer_id = null,
  created_by = null,
}, transaction) {
  const cleanMaterial = normalizeMaterialName(material_name);
  const cleanThickness = normalizeThickness(thickness_mm);
  const cleanOwnership = ownership_type === 'customer' ? 'customer' : 'company';
  const cleanCustomerId = cleanOwnership === 'customer' ? (customer_id || null) : null;

  const where = {
    material_name: cleanMaterial,
    thickness_mm: cleanThickness,
    ownership_type: cleanOwnership,
    customer_id: cleanCustomerId,
  };

  let stock = await ScrapWeightStock.findOne({ where, transaction });
  if (!stock) {
    stock = await ScrapWeightStock.create({
      ...where,
      weight_kg: 0,
      total_in_kg: 0,
      total_out_kg: 0,
      created_by,
    }, { transaction });
  }
  return stock;
}

async function recordScrapIn({
  material_name,
  thickness_mm,
  ownership_type = 'company',
  customer_id = null,
  weight_kg,
  source_type = 'job_card_cutting',
  job_card_id = null,
  job_number = null,
  reference_no = null,
  transaction_date = null,
  remarks = null,
  created_by = null,
}, transaction) {
  const qtyKg = toKg(weight_kg);
  if (qtyKg <= 0) {
    const err = new Error('Scrap weight (KG) must be greater than 0');
    err.status = 400;
    throw err;
  }

  const stock = await getOrCreateStock({
    material_name,
    thickness_mm,
    ownership_type,
    customer_id,
    created_by,
  }, transaction);

  const newWeight = toKg(parseFloat(stock.weight_kg || 0) + qtyKg);
  const newTotalIn = toKg(parseFloat(stock.total_in_kg || 0) + qtyKg);

  await stock.update({
    weight_kg: newWeight,
    total_in_kg: newTotalIn,
  }, { transaction });

  const ledger = await ScrapWeightLedger.create({
    scrap_weight_stock_id: stock.id,
    ownership_type: stock.ownership_type,
    customer_id: stock.customer_id,
    transaction_type: 'IN',
    source_type,
    weight_kg: qtyKg,
    job_card_id,
    job_number,
    reference_no,
    transaction_date: transaction_date || new Date(),
    remarks,
    created_by,
  }, { transaction });

  return { stock, ledger };
}

async function recordScrapOut({
  stock_id = null,
  material_name,
  thickness_mm,
  ownership_type = 'company',
  customer_id = null,
  weight_kg,
  source_type = 'sale',
  rate_per_kg = null,
  buyer_name = null,
  job_card_id = null,
  job_number = null,
  reference_no = null,
  transaction_date = null,
  remarks = null,
  created_by = null,
}, transaction) {
  const qtyKg = toKg(weight_kg);
  if (qtyKg <= 0) {
    const err = new Error('Scrap weight (KG) must be greater than 0');
    err.status = 400;
    throw err;
  }

  let stock = null;
  if (stock_id) {
    stock = await ScrapWeightStock.findByPk(stock_id, { transaction });
  } else {
    stock = await ScrapWeightStock.findOne({
      where: {
        material_name: normalizeMaterialName(material_name),
        thickness_mm: normalizeThickness(thickness_mm),
        ownership_type: ownership_type === 'customer' ? 'customer' : 'company',
        customer_id: ownership_type === 'customer' ? (customer_id || null) : null,
      },
      transaction,
    });
  }

  if (!stock) {
    const err = new Error('Scrap stock not found for this material and thickness');
    err.status = 404;
    throw err;
  }

  const available = toKg(parseFloat(stock.weight_kg || 0));
  if (qtyKg > available + 0.0001) {
    const err = new Error(
      `Insufficient scrap weight for ${stock.material_name} (${stock.thickness_mm}mm). Available: ${available} KG, requested: ${qtyKg} KG`
    );
    err.status = 400;
    throw err;
  }

  const parsedRate = rate_per_kg != null && rate_per_kg !== '' ? Number(parseFloat(rate_per_kg).toFixed(2)) : null;
  const totalAmount = parsedRate != null ? Number((qtyKg * parsedRate).toFixed(2)) : null;

  const newWeight = Math.max(0, toKg(available - qtyKg));
  const newTotalOut = toKg(parseFloat(stock.total_out_kg || 0) + qtyKg);

  await stock.update({
    weight_kg: newWeight,
    total_out_kg: newTotalOut,
  }, { transaction });

  const ledger = await ScrapWeightLedger.create({
    scrap_weight_stock_id: stock.id,
    ownership_type: stock.ownership_type,
    customer_id: stock.customer_id,
    transaction_type: 'OUT',
    source_type,
    weight_kg: qtyKg,
    rate_per_kg: parsedRate,
    total_amount: totalAmount,
    buyer_name: buyer_name ? String(buyer_name).trim() : null,
    job_card_id,
    job_number,
    reference_no: reference_no ? String(reference_no).trim() : null,
    transaction_date: transaction_date || new Date(),
    remarks: remarks ? String(remarks).trim() : null,
    created_by,
  }, { transaction });

  return { stock, ledger };
}

async function deductForCuttingStart({ jobCard, weight_kg, created_by }, transaction) {
  const qtyKg = toKg(weight_kg);
  if (qtyKg <= 0) {
    return null;
  }

  return recordScrapOut({
    material_name: jobCard.material_name,
    thickness_mm: jobCard.thickness_mm,
    ownership_type: 'company',
    customer_id: null,
    weight_kg: qtyKg,
    source_type: 'cutting_reuse',
    job_card_id: jobCard.id,
    job_number: jobCard.job_number,
    remarks: `Reused company scrap in cutting for ${jobCard.job_number}`,
    created_by,
  }, transaction);
}

async function recordCuttingCompletionScrap({ jobCard, created_by }, transaction) {
  const existing = await ScrapWeightLedger.findOne({
    where: {
      job_card_id: jobCard.id,
      source_type: 'job_card_cutting',
      transaction_type: 'IN',
      is_reversed: false,
    },
    transaction,
  });
  if (existing) {
    return null;
  }

  const report = await ProductionReport.findOne({
    where: { job_card_id: jobCard.id },
    order: [['created_at', 'DESC']],
    transaction,
  });

  if (!report) {
    return null;
  }

  const rawLeft = report.waste_weight_kg ?? report.parsed_payload?.pureMaterial?.leftWeightKg ?? 0;
  const leftWeightKg = toKg(rawLeft);
  if (leftWeightKg <= 0) {
    return null;
  }

  // with_material === true means "Material Provided By Customer"
  const isCustomerMaterial = Boolean(jobCard.with_material);
  const ownershipType = isCustomerMaterial ? 'customer' : 'company';
  const customerId = isCustomerMaterial ? jobCard.customer_id : null;

  const materialName = jobCard.material_name || report.material_name || 'Unknown';
  const thicknessMm = jobCard.thickness_mm || normalizeThickness(report.thickness);

  return recordScrapIn({
    material_name: materialName,
    thickness_mm: thicknessMm,
    ownership_type: ownershipType,
    customer_id: customerId,
    weight_kg: leftWeightKg,
    source_type: 'job_card_cutting',
    job_card_id: jobCard.id,
    job_number: jobCard.job_number,
    reference_no: report.original_filename || 'Production.pdf',
    remarks: isCustomerMaterial
      ? `Customer scrap from ${jobCard.job_number} (Left weight ${leftWeightKg} KG)`
      : `Auto-logged scrap from ${jobCard.job_number} (Left weight ${leftWeightKg} KG)`,
    created_by,
  }, transaction);
}

async function restoreForCuttingRollback({ job_card_id, created_by }, transaction) {
  const ledgers = await ScrapWeightLedger.findAll({
    where: {
      job_card_id,
      is_reversed: false,
      source_type: { [Op.in]: ['cutting_reuse', 'job_card_cutting'] },
    },
    transaction,
  });

  for (const entry of ledgers) {
    const stock = await ScrapWeightStock.findByPk(entry.scrap_weight_stock_id, { transaction });
    if (!stock) continue;

    const entryKg = toKg(entry.weight_kg);
    if (entry.transaction_type === 'OUT') {
      // Restore reused scrap back to stock
      await stock.update({
        weight_kg: toKg(parseFloat(stock.weight_kg || 0) + entryKg),
        total_out_kg: Math.max(0, toKg(parseFloat(stock.total_out_kg || 0) - entryKg)),
      }, { transaction });

      await ScrapWeightLedger.create({
        scrap_weight_stock_id: stock.id,
        ownership_type: stock.ownership_type,
        customer_id: stock.customer_id,
        transaction_type: 'IN',
        source_type: 'cutting_rollback',
        weight_kg: entryKg,
        job_card_id: entry.job_card_id,
        job_number: entry.job_number,
        remarks: `Reversed cutting reuse on rollback (${entry.job_number || `JC #${job_card_id}`})`,
        created_by,
      }, { transaction });
    } else if (entry.transaction_type === 'IN') {
      // Reverse auto-logged cutting scrap if rolled back
      await stock.update({
        weight_kg: Math.max(0, toKg(parseFloat(stock.weight_kg || 0) - entryKg)),
        total_in_kg: Math.max(0, toKg(parseFloat(stock.total_in_kg || 0) - entryKg)),
      }, { transaction });

      await ScrapWeightLedger.create({
        scrap_weight_stock_id: stock.id,
        ownership_type: stock.ownership_type,
        customer_id: stock.customer_id,
        transaction_type: 'OUT',
        source_type: 'cutting_rollback',
        weight_kg: entryKg,
        job_card_id: entry.job_card_id,
        job_number: entry.job_number,
        remarks: `Reversed cutting scrap on rollback (${entry.job_number || `JC #${job_card_id}`})`,
        created_by,
      }, { transaction });
    }

    await entry.update({ is_reversed: true }, { transaction });
  }
}

async function getAvailability({ material_name, thickness_mm }) {
  const cleanMaterial = normalizeMaterialName(material_name);
  const cleanThickness = normalizeThickness(thickness_mm);

  const stocks = await ScrapWeightStock.findAll({
    where: {
      ownership_type: 'company',
      thickness_mm: cleanThickness,
      material_name: { [Op.iLike]: cleanMaterial },
    },
  });

  const availableKg = toKg(stocks.reduce((sum, s) => sum + parseFloat(s.weight_kg || 0), 0));
  return {
    material_name: cleanMaterial,
    thickness_mm: cleanThickness,
    available_weight_kg: availableKg,
  };
}

async function listStocks({ ownership_type, search, customer_id }) {
  const where = {};
  if (ownership_type === 'company' || ownership_type === 'customer') {
    where.ownership_type = ownership_type;
  }
  if (customer_id) {
    where.customer_id = Number(customer_id);
  }
  if (search && String(search).trim()) {
    where.material_name = { [Op.iLike]: `%${String(search).trim()}%` };
  }

  const stocks = await ScrapWeightStock.findAll({
    where,
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'company_name', 'customer_code'] },
    ],
    order: [
      ['ownership_type', 'ASC'],
      ['material_name', 'ASC'],
      ['thickness_mm', 'ASC'],
    ],
  });

  const allStocks = await ScrapWeightStock.findAll({
    attributes: ['ownership_type', 'weight_kg', 'total_in_kg', 'total_out_kg'],
  });

  const summary = {
    company_available_kg: 0,
    customer_available_kg: 0,
    total_in_kg: 0,
    total_out_kg: 0,
    total_sale_amount: 0,
  };

  for (const s of allStocks) {
    const w = parseFloat(s.weight_kg || 0);
    if (s.ownership_type === 'customer') {
      summary.customer_available_kg += w;
    } else {
      summary.company_available_kg += w;
    }
    summary.total_in_kg += parseFloat(s.total_in_kg || 0);
    summary.total_out_kg += parseFloat(s.total_out_kg || 0);
  }

  const saleSum = await ScrapWeightLedger.sum('total_amount', {
    where: {
      transaction_type: 'OUT',
      source_type: 'sale',
      is_reversed: false,
    },
  });
  summary.total_sale_amount = Number(parseFloat(saleSum || 0).toFixed(2));
  summary.company_available_kg = toKg(summary.company_available_kg);
  summary.customer_available_kg = toKg(summary.customer_available_kg);
  summary.total_in_kg = toKg(summary.total_in_kg);
  summary.total_out_kg = toKg(summary.total_out_kg);

  return { stocks, summary };
}

async function listLedgers({
  ownership_type,
  transaction_type,
  source_type,
  customer_id,
  stock_id,
  search,
  page = 1,
  limit = 50,
}) {
  const where = {};
  if (ownership_type === 'company' || ownership_type === 'customer') {
    where.ownership_type = ownership_type;
  }
  if (transaction_type === 'IN' || transaction_type === 'OUT') {
    where.transaction_type = transaction_type;
  }
  if (source_type) {
    where.source_type = source_type;
  }
  if (customer_id) {
    where.customer_id = Number(customer_id);
  }
  if (stock_id) {
    where.scrap_weight_stock_id = Number(stock_id);
  }
  if (search && String(search).trim()) {
    const q = `%${String(search).trim()}%`;
    where[Op.or] = [
      { job_number: { [Op.iLike]: q } },
      { buyer_name: { [Op.iLike]: q } },
      { reference_no: { [Op.iLike]: q } },
      { remarks: { [Op.iLike]: q } },
    ];
  }

  const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
  const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
  const offset = (parsedPage - 1) * parsedLimit;

  const { rows, count } = await ScrapWeightLedger.findAndCountAll({
    where,
    include: [
      { model: ScrapWeightStock, as: 'stock', attributes: ['id', 'material_name', 'thickness_mm', 'ownership_type'] },
      { model: Customer, as: 'customer', attributes: ['id', 'company_name', 'customer_code'] },
      { model: User, as: 'createdByUser', attributes: ['id', 'username', 'full_name'] },
    ],
    order: [['transaction_date', 'DESC'], ['id', 'DESC']],
    limit: parsedLimit,
    offset,
  });

  return {
    ledgers: rows,
    total: count,
    page: parsedPage,
    limit: parsedLimit,
  };
}

async function recordSaleOrReturn({
  stock_id,
  weight_kg,
  rate_per_kg,
  buyer_name,
  reference_no,
  transaction_date,
  remarks,
  action_type = 'sale',
  created_by,
}) {
  const sourceType = action_type === 'returned_to_customer' ? 'returned_to_customer' : 'sale';
  return sequelize.transaction(async (transaction) => {
    return recordScrapOut({
      stock_id,
      weight_kg,
      source_type: sourceType,
      rate_per_kg: sourceType === 'sale' ? rate_per_kg : null,
      buyer_name: sourceType === 'sale' ? buyer_name : null,
      reference_no,
      transaction_date,
      remarks,
      created_by,
    }, transaction);
  });
}

async function manualAdjust({
  material_name,
  thickness_mm,
  ownership_type = 'company',
  customer_id = null,
  transaction_type = 'IN',
  weight_kg,
  remarks,
  created_by,
}) {
  return sequelize.transaction(async (transaction) => {
    if (transaction_type === 'OUT') {
      return recordScrapOut({
        material_name,
        thickness_mm,
        ownership_type,
        customer_id,
        weight_kg,
        source_type: 'manual_adjustment',
        remarks: remarks || 'Manual scrap weight deduction',
        created_by,
      }, transaction);
    }

    return recordScrapIn({
      material_name,
      thickness_mm,
      ownership_type,
      customer_id,
      weight_kg,
      source_type: 'manual_adjustment',
      remarks: remarks || 'Manual scrap weight addition',
      created_by,
    }, transaction);
  });
}

module.exports = {
  getOrCreateStock,
  recordScrapIn,
  recordScrapOut,
  deductForCuttingStart,
  recordCuttingCompletionScrap,
  restoreForCuttingRollback,
  getAvailability,
  listStocks,
  listLedgers,
  recordSaleOrReturn,
  manualAdjust,
};
