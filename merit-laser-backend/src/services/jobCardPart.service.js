const { Op } = require('sequelize');
const {
  JobCard,
  JobCardPart,
  JobCardPartProcess,
  ProductionReport,
  ProductionReportPart,
  Invoice,
  InvoiceItem,
  InvoiceJobCard,
  QCInspection,
  Customer,
  MaterialMaster,
  User,
  sequelize,
} = require('../models');
const { generateSequentialCode, generateFlatCode } = require('../utils/codeHelpers');
const invoiceMergeService = require('./invoiceMerge.service');
const { formatPartProcess } = require('./partProcess.service');
const INVOICEABLE_STATUSES = ['Invoicing', 'Dispatch', 'Completed'];

const PART_STATUSES = [
  'Pending',
  'Cutting',
  'Cutting QC',
  'Bending',
  'Bending QC',
  'Extra Processes',
  'Charges',
  'Invoicing',
  'Dispatch',
  'Completed',
];

function formatPart(part) {
  const plain = part.get ? part.get({ plain: true }) : part;
  return {
    id: plain.id,
    job_card_id: plain.job_card_id,
    production_report_id: plain.production_report_id,
    part_index: plain.part_index,
    part_file_name: plain.part_file_name,
    preview_image_path: plain.preview_image_path || null,
    size_x: plain.size_x != null ? Number(plain.size_x) : null,
    size_y: plain.size_y != null ? Number(plain.size_y) : null,
    material_name: plain.material_name,
    thickness_mm: plain.thickness_mm != null ? Number(plain.thickness_mm) : null,
    required_qty: plain.required_qty,
    placed_qty: plain.placed_qty,
    weight_kg: plain.weight_kg != null ? Number(plain.weight_kg) : null,
    cutting_length_mm: plain.cutting_length_mm != null ? Number(plain.cutting_length_mm) : null,
    marking_length_mm: plain.marking_length_mm != null ? Number(plain.marking_length_mm) : null,
    pierces: plain.pierces,
    total_process_length_mm: plain.total_process_length_mm != null ? Number(plain.total_process_length_mm) : null,
    no_of_bends: plain.no_of_bends,
    skip_bending: Boolean(plain.skip_bending),
    nc_file: plain.nc_file,
    order_no: plain.order_no,
    status: plain.status,
    cutting_qc_status: plain.cutting_qc_status,
    cutting_qc_reject_reason: plain.cutting_qc_reject_reason || null,
    bending_qc_status: plain.bending_qc_status,
    bending_qc_reject_reason: plain.bending_qc_reject_reason || null,
    unit_price: plain.unit_price != null ? Number(plain.unit_price) : null,
    charges_amount: plain.charges_amount != null ? Number(plain.charges_amount) : null,
    tax_invoice_id: plain.tax_invoice_id,
    billing_status: plain.billing_status,
    dispatched_at: plain.dispatched_at,
    completed_at: plain.completed_at,
    dispatch_status: plain.dispatch_status || null,
    dispatch_user_id: plain.dispatch_user_id || null,
    dispatch_user: plain.dispatch_user || null,
    challan_number: plain.challan_number || null,
    challan_date: plain.challan_date || null,
    vehicle_number: plain.vehicle_number || null,
    driver_name: plain.driver_name || null,
    transporter_name: plain.transporter_name || null,
    lr_number: plain.lr_number || null,
    challan_remarks: plain.challan_remarks || null,
    extraProcesses: Array.isArray(plain.extraProcesses)
      ? plain.extraProcesses
        .slice()
        .sort((a, b) => (a.sequence_order - b.sequence_order) || (a.id - b.id))
        .map(formatPartProcess)
      : [],
    jobCard: plain.jobCard
      ? {
          id: plain.jobCard.id,
          job_number: plain.jobCard.job_number,
          status: plain.jobCard.status,
          customer_id: plain.jobCard.customer_id,
        }
      : undefined,
  };
}

async function jobCardHasParts(jobCardId, transaction) {
  const count = await JobCardPart.count({
    where: { job_card_id: jobCardId },
    transaction,
  });
  return count > 0;
}

async function listParts(jobCardId) {
  const rows = await JobCardPart.findAll({
    where: { job_card_id: jobCardId },
    include: [{
      model: JobCardPartProcess,
      as: 'extraProcesses',
      required: false,
    }],
    order: [['part_index', 'ASC'], ['id', 'ASC']],
  });
  return rows.map(formatPart);
}

async function searchParts({ search, status, job_card_id, page = 1, limit = 25 } = {}) {
  const where = {};
  if (job_card_id) where.job_card_id = parseInt(job_card_id, 10);
  if (status && PART_STATUSES.includes(status)) where.status = status;
  if (search && String(search).trim()) {
    const term = `%${String(search).trim()}%`;
    where[Op.or] = [
      { part_file_name: { [Op.iLike]: term } },
      { order_no: { [Op.iLike]: term } },
      { nc_file: { [Op.iLike]: term } },
    ];
  }

  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100);
  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const { count, rows } = await JobCardPart.findAndCountAll({
    where,
    include: [{
      model: JobCard,
      as: 'jobCard',
      attributes: ['id', 'job_number', 'status', 'customer_id'],
      include: [{ model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name'] }],
    }],
    order: [['job_card_id', 'DESC'], ['part_index', 'ASC'], ['id', 'ASC']],
    limit: safeLimit,
    offset: (safePage - 1) * safeLimit,
  });

  return {
    total: count,
    page: safePage,
    limit: safeLimit,
    parts: rows.map(formatPart),
  };
}

async function replacePartsFromReport(jobCard, report, parts, transaction) {
  await JobCardPart.destroy({ where: { job_card_id: jobCard.id }, transaction });
  await ProductionReportPart.destroy({ where: { production_report_id: report.id }, transaction });

  const created = [];
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    const placedQty = parseInt(part.placedQty ?? part.placed_qty ?? part.requiredQty ?? 1, 10) || 1;
    const requiredQty = parseInt(part.requiredQty ?? part.required_qty ?? placedQty, 10) || placedQty;
    const noOfBends = parseInt(part.noOfBends ?? part.no_of_bends ?? 0, 10) || 0;
    const payload = {
      job_card_id: jobCard.id,
      production_report_id: report.id,
      part_index: parseInt(part.no ?? part.part_index ?? i + 1, 10) || i + 1,
      part_file_name: part.partFileName || part.part_file_name || `Part-${i + 1}`,
      preview_image_path: part.previewImagePath || part.preview_image_path || null,
      size_x: part.sizeX ?? part.size_x ?? null,
      size_y: part.sizeY ?? part.size_y ?? null,
      material_name: part.material || part.material_name || jobCard.material_name,
      thickness_mm: part.thicknessMm ?? part.thickness_mm ?? jobCard.thickness_mm,
      required_qty: requiredQty,
      placed_qty: placedQty,
      weight_kg: part.weightKg ?? part.weight_kg ?? null,
      cutting_length_mm: part.cuttingLengthMm ?? part.cutting_length_mm ?? null,
      marking_length_mm: part.markingLengthMm ?? part.marking_length_mm ?? null,
      pierces: parseInt(part.pierces ?? 0, 10) || 0,
      total_process_length_mm: part.totalProcessLengthMm ?? part.total_process_length_mm ?? null,
      no_of_bends: noOfBends,
      nc_file: part.ncFile || part.nc_file || report.nc_file || null,
      order_no: part.orderNo || part.order_no || report.order_no || null,
      status: jobCard.cutting_completed_at ? 'Cutting QC' : (jobCard.status === 'Cutting' ? 'Cutting' : 'Pending'),
      cutting_qc_status: jobCard.cutting_completed_at ? 'pending' : null,
    };
    created.push(await JobCardPart.create(payload, { transaction }));
    await ProductionReportPart.create({
      production_report_id: report.id,
      job_card_id: jobCard.id,
      part_index: payload.part_index,
      part_file_name: payload.part_file_name,
      preview_image_path: payload.preview_image_path,
      size_x: payload.size_x,
      size_y: payload.size_y,
      material_name: payload.material_name,
      thickness_mm: payload.thickness_mm,
      required_qty: payload.required_qty,
      placed_qty: payload.placed_qty,
      weight_kg: payload.weight_kg,
      cutting_length_mm: payload.cutting_length_mm,
      marking_length_mm: payload.marking_length_mm,
      pierces: payload.pierces,
      total_process_length_mm: payload.total_process_length_mm,
      no_of_bends: payload.no_of_bends,
      nc_file: payload.nc_file,
      order_no: payload.order_no,
    }, { transaction });
  }

  const totalQty = created.reduce((sum, part) => sum + (part.placed_qty || 0), 0);
  const bendingRequired = created.some((part) => (part.no_of_bends || 0) > 0);
  await jobCard.update({
    production_report_id: report.id,
    order_no: report.order_no || jobCard.order_no,
    nc_file: report.nc_file || jobCard.nc_file,
    material_name: report.material_name || jobCard.material_name,
    thickness_mm: report.thickness ? parseFloat(String(report.thickness)) || jobCard.thickness_mm : jobCard.thickness_mm,
    bending_required: bendingRequired || jobCard.bending_required,
  }, { transaction });

  return { parts: created.map(formatPart), totalQty, bendingRequired };
}

async function startPartsAfterCutting(jobCardId, transaction) {
  await JobCardPart.update({
    status: 'Cutting QC',
    cutting_qc_status: 'pending',
  }, {
    where: { job_card_id: jobCardId },
    transaction,
  });
}

async function syncJobCardFromParts(jobCardId, transaction) {
  const jobCard = await JobCard.findByPk(jobCardId, { transaction });
  if (!jobCard) return null;
  const parts = await JobCardPart.findAll({ where: { job_card_id: jobCardId }, transaction });
  if (!parts.length) return jobCard;

  if (!jobCard.cutting_completed_at) {
    return jobCard;
  }

  const statuses = [...new Set(parts.map((part) => part.status))];
  const allCompleted = parts.every((part) => part.status === 'Completed');
  const billedCount = parts.filter((part) => part.tax_invoice_id).length;
  let nextStatus = jobCard.status;
  if (allCompleted) {
    nextStatus = 'Completed';
  } else if (statuses.length === 1) {
    nextStatus = statuses[0];
  } else {
    nextStatus = 'In Progress';
  }

  const updates = { status: nextStatus };
  if (allCompleted) {
    updates.dispatched_at = jobCard.dispatched_at || new Date();
    updates.dispatch_status = 'dispatched';
  }
  if (billedCount === 0) updates.billing_status = 'UNBILLED';
  else if (billedCount < parts.length) updates.billing_status = 'PARTIALLY_INVOICED';
  else updates.billing_status = 'FULLY_INVOICED';

  await jobCard.update(updates, { transaction });
  return jobCard;
}

async function hasPendingExtraProcesses(partId, transaction) {
  const count = await JobCardPartProcess.count({
    where: {
      job_card_part_id: partId,
      status: { [Op.ne]: 'Completed' },
    },
    transaction,
  });
  return count > 0;
}

async function nextStatusAfterCuttingQc(part, transaction) {
  if ((part.no_of_bends || 0) > 0 && !part.skip_bending) return 'Bending';
  if (await hasPendingExtraProcesses(part.id, transaction)) return 'Extra Processes';
  return 'Charges';
}

async function applyPartAction(jobCardId, partId, action, data, reqUser) {
  const jobCard = await JobCard.findByPk(jobCardId);
  if (!jobCard) {
    const err = new Error('Job Card not found');
    err.status = 404;
    throw err;
  }
  const part = await JobCardPart.findOne({ where: { id: partId, job_card_id: jobCardId } });
  if (!part) {
    const err = new Error('Part not found on this Job Card');
    err.status = 404;
    throw err;
  }

  const now = new Date();
  const updates = {};

  switch (action) {
    case 'pass_cutting_qc':
      if (part.status !== 'Cutting QC') throw Object.assign(new Error('Part must be in Cutting QC'), { status: 400 });
      updates.cutting_qc_status = 'passed';
      updates.status = await nextStatusAfterCuttingQc(part);
      if (updates.status === 'Bending') updates.bending_qc_status = null;
      if (data?.qualityCheck) {
        updates.qc_quality_data = { ...(part.qc_quality_data || {}), cutting: data.qualityCheck };
      }
      if (data?.inspection) {
        updates.qc_inspection_data = { ...(part.qc_inspection_data || {}), cutting: data.inspection };
      }
      break;
    case 'reject_cutting_qc': {
      if (part.status !== 'Cutting QC') throw Object.assign(new Error('Part must be in Cutting QC'), { status: 400 });
      const reason = String(data?.reason || data?.reject_reason || '').trim();
      if (!reason) throw Object.assign(new Error('Rejection reason is required'), { status: 400 });
      updates.cutting_qc_status = 'rejected';
      updates.cutting_qc_reject_reason = reason;
      updates.status = 'Cutting QC';
      break;
    }
    case 'start_bending':
      if (part.status !== 'Bending') throw Object.assign(new Error('Part must be in Bending'), { status: 400 });
      if ((part.no_of_bends || 0) <= 0) throw Object.assign(new Error('This part has no bends'), { status: 400 });
      if (part.bending_qc_status === 'in_progress') throw Object.assign(new Error('Bending is already started for this part'), { status: 400 });
      updates.status = 'Bending';
      updates.bending_qc_status = 'in_progress';
      break;
    case 'complete_bending':
      if (part.status !== 'Bending') throw Object.assign(new Error('Part must be in Bending'), { status: 400 });
      if (part.bending_qc_status !== 'in_progress') {
        throw Object.assign(new Error('Start bending before completing this part'), { status: 400 });
      }
      updates.status = 'Bending QC';
      updates.bending_qc_status = 'pending';
      break;
    case 'pass_bending_qc':
      if (part.status !== 'Bending QC') throw Object.assign(new Error('Part must be in Bending QC'), { status: 400 });
      updates.bending_qc_status = 'passed';
      updates.status = (await hasPendingExtraProcesses(part.id)) ? 'Extra Processes' : 'Charges';
      if (data?.qualityCheck) {
        updates.qc_quality_data = { ...(part.qc_quality_data || {}), bending: data.qualityCheck };
      }
      if (data?.inspection) {
        updates.qc_inspection_data = { ...(part.qc_inspection_data || {}), bending: data.inspection };
      }
      break;
    case 'reject_bending_qc': {
      if (part.status !== 'Bending QC') throw Object.assign(new Error('Part must be in Bending QC'), { status: 400 });
      const reason = String(data?.reason || data?.reject_reason || '').trim();
      if (!reason) throw Object.assign(new Error('Rejection reason is required'), { status: 400 });
      updates.bending_qc_status = 'rejected';
      updates.bending_qc_reject_reason = reason;
      updates.status = 'Bending';
      break;
    }
    case 'start_extra_process': {
      if (part.status !== 'Extra Processes') {
        throw Object.assign(new Error('Part must be in Extra Processes'), { status: 400 });
      }
      const processes = await JobCardPartProcess.findAll({
        where: { job_card_part_id: part.id },
        order: [['sequence_order', 'ASC'], ['id', 'ASC']],
      });
      const target = data?.process_id
        ? processes.find((p) => p.id === Number(data.process_id))
        : processes.find((p) => p.status === 'Pending');
      if (!target) {
        throw Object.assign(new Error('No pending extra process found for this part'), { status: 400 });
      }
      if (target.status === 'Completed') {
        throw Object.assign(new Error(`${target.process_name} is already completed`), { status: 400 });
      }
      await target.update({
        status: 'In Progress',
        started_at: target.started_at || now,
      });
      break;
    }
    case 'complete_extra_process': {
      if (part.status !== 'Extra Processes') {
        throw Object.assign(new Error('Part must be in Extra Processes'), { status: 400 });
      }
      const processes = await JobCardPartProcess.findAll({
        where: { job_card_part_id: part.id },
        order: [['sequence_order', 'ASC'], ['id', 'ASC']],
      });
      const target = data?.process_id
        ? processes.find((p) => p.id === Number(data.process_id))
        : (processes.find((p) => p.status === 'In Progress') || processes.find((p) => p.status === 'Pending'));
      if (!target) {
        throw Object.assign(new Error('No active extra process found for this part'), { status: 400 });
      }
      if (target.status === 'Completed') {
        throw Object.assign(new Error(`${target.process_name} is already completed`), { status: 400 });
      }
      await target.update({
        status: 'Completed',
        started_at: target.started_at || now,
        completed_at: now,
        completed_by: reqUser?.id || null,
        remarks: data?.remarks !== undefined ? String(data.remarks || '').trim() || null : target.remarks,
      });
      const remaining = processes.some((p) => p.id !== target.id && p.status !== 'Completed');
      if (!remaining) {
        updates.status = 'Charges';
      }
      break;
    }
    case 'mark_charges': {
      if (part.status !== 'Charges') throw Object.assign(new Error('Part must be in Charges'), { status: 400 });
      const unitPrice = Number(data?.unit_price);
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        throw Object.assign(new Error('unit_price is required'), { status: 400 });
      }
      updates.unit_price = unitPrice;
      updates.charges_amount = Number((unitPrice * (part.placed_qty || 0)).toFixed(2));
      updates.status = 'Invoicing';
      break;
    }
    case 'assign_dispatch': {
      if (part.status !== 'Dispatch') throw Object.assign(new Error('Part must be in Dispatch'), { status: 400 });
      const userId = parseInt(data?.dispatch_user_id, 10);
      if (!userId) throw Object.assign(new Error('dispatch_user_id is required'), { status: 400 });
      const user = await User.findByPk(userId, { attributes: ['id', 'full_name', 'username'] });
      if (!user) throw Object.assign(new Error('Dispatch user not found'), { status: 404 });
      updates.dispatch_user_id = user.id;
      updates.dispatch_user = user.full_name || user.username;
      updates.dispatch_status = part.dispatch_status || 'ready_for_dispatch';
      break;
    }
    case 'create_challan': {
      if (part.status !== 'Dispatch') throw Object.assign(new Error('Part must be in Dispatch'), { status: 400 });
      let challanNo = String(data?.challan_number || '').trim();
      if (!challanNo || data?.auto_generate) {
        challanNo = await generateFlatCode(JobCardPart, 'challan_number', 'DC');
      }
      updates.challan_number = challanNo;
      updates.challan_date = data?.challan_date || now.toISOString().slice(0, 10);
      updates.vehicle_number = data?.vehicle_number ? String(data.vehicle_number).trim() : null;
      updates.driver_name = data?.driver_name ? String(data.driver_name).trim() : null;
      updates.transporter_name = data?.transporter_name ? String(data.transporter_name).trim() : null;
      updates.lr_number = data?.lr_number ? String(data.lr_number).trim() : null;
      updates.challan_remarks = data?.challan_remarks ? String(data.challan_remarks).trim() : null;
      updates.dispatch_status = 'ready_to_dispatch';
      break;
    }
    case 'mark_dispatched':
      if (part.status !== 'Dispatch') throw Object.assign(new Error('Part must be in Dispatch'), { status: 400 });
      updates.status = 'Completed';
      updates.dispatch_status = 'dispatched';
      updates.dispatched_at = now;
      updates.completed_at = now;
      break;
    default:
      throw Object.assign(new Error('Invalid part action'), { status: 400 });
  }

  const transaction = await sequelize.transaction();
  try {
    await part.update(updates, { transaction });
    if ((action === 'pass_cutting_qc' || action === 'pass_bending_qc') && (data?.qualityCheck || data?.inspection)) {
      const inspectionType = action === 'pass_cutting_qc' ? 'Cutting' : 'Bending';
      const insp = data.inspection || {};
      await QCInspection.create({
        job_card_id: jobCardId,
        job_card_part_id: part.id,
        inspection_type: inspectionType,
        status: 'Passed',
        inspector_id: reqUser?.id || null,
        inspected_at: now,
        start_time: now,
        end_time: now,
        accepted_qty: Number(insp.accepted_qty ?? part.placed_qty ?? 0) || 0,
        rejected_qty: Number(insp.rejected_qty ?? 0) || 0,
        rework_qty: Number(insp.rework_qty ?? 0) || 0,
        remarks: insp.remarks || data.qualityCheck?.deviation_reason || null,
        dimensional_inspection: insp.dimensional_inspection || null,
        visual_inspection: insp.visual_inspection || null,
      }, { transaction });
    }
    await syncJobCardFromParts(jobCardId, transaction);
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }

  const refreshed = await JobCardPart.findByPk(part.id);
  return formatPart(refreshed);
}

async function bulkApplyPartAction(partIds, action, data, reqUser) {
  const ids = Array.isArray(partIds)
    ? [...new Set(partIds.map((id) => parseInt(id, 10)).filter((id) => Number.isInteger(id) && id > 0))]
    : [];
  if (!ids.length) {
    throw Object.assign(new Error('Select at least one part'), { status: 400 });
  }

  const parts = await JobCardPart.findAll({
    where: { id: { [Op.in]: ids } },
    order: [['job_card_id', 'ASC'], ['part_index', 'ASC'], ['id', 'ASC']],
  });
  if (!parts.length) {
    throw Object.assign(new Error('No matching parts found'), { status: 404 });
  }

  const unitPrices = data?.unit_prices && typeof data.unit_prices === 'object' ? data.unit_prices : null;
  let succeeded = 0;
  const errors = [];

  for (const part of parts) {
    try {
      const payload = { ...(data || {}) };
      if (action === 'mark_charges' && unitPrices && unitPrices[part.id] !== undefined) {
        payload.unit_price = unitPrices[part.id];
      }
      await applyPartAction(part.job_card_id, part.id, action, payload, reqUser);
      succeeded += 1;
    } catch (err) {
      errors.push({
        part_id: part.id,
        part_file_name: part.part_file_name,
        error: err.message || 'Action failed',
      });
    }
  }

  if (succeeded === 0 && errors.length > 0) {
    throw Object.assign(new Error(errors[0].error), { status: 400 });
  }

  return {
    total: parts.length,
    succeeded,
    failed: errors.length,
    errors,
  };
}

function resolvePartInvoiceRate(part, data) {
  const rate = Number(data?.part_prices?.[part.id] ?? data?.unit_price ?? part.unit_price);
  if (!Number.isFinite(rate) || rate < 0) {
    const err = new Error(`Set a unit price for ${part.part_file_name} before invoicing`);
    err.status = 400;
    throw err;
  }
  return rate;
}

async function createInvoiceForParts(parts, data, reqUser) {
  const customerIds = [...new Set(parts.map((part) => part.jobCard?.customer_id).filter(Boolean))];
  if (customerIds.length !== 1) {
    const err = new Error('Selected parts must belong to the same customer');
    err.status = 400;
    throw err;
  }

  const customer = await Customer.findByPk(customerIds[0], {
    attributes: ['id', 'name', 'company_name', 'gst_number'],
  });
  if (!customer) {
    const err = new Error('Customer not found');
    err.status = 404;
    throw err;
  }

  const taxRate = Number(data?.tax_rate_pct ?? 18);
  const items = parts.map((part) => {
    const qty = Number(part.placed_qty || 0);
    const rate = resolvePartInvoiceRate(part, data);
    const amount = invoiceMergeService.roundMoney(qty * rate);
    return { part, qty, rate, amount };
  });
  const subtotal = invoiceMergeService.roundMoney(items.reduce((sum, item) => sum + item.amount, 0));
  if (subtotal <= 0) {
    const err = new Error('Invoice subtotal must be greater than zero');
    err.status = 400;
    throw err;
  }

  const tax = invoiceMergeService.calculateTaxSplit(subtotal, taxRate, customer.gst_number);
  const invoiceDate = invoiceMergeService.toDateOnly(data?.invoice_date) || invoiceMergeService.todayDateOnly();
  const dueDate = invoiceMergeService.toDateOnly(data?.due_date) || invoiceMergeService.addDays(invoiceDate, 30);
  const invoiceType = data?.invoice_type === 'Proforma Invoice' ? 'Proforma Invoice' : 'Tax Invoice';
  const jobIds = [...new Set(parts.map((part) => part.job_card_id))];

  const transaction = await sequelize.transaction();
  try {
    const invoiceNumber = await generateSequentialCode(Invoice, 'invoice_number', 'INV', transaction);
    const invoice = await Invoice.create({
      job_card_id: parts[0].job_card_id,
      customer_id: customer.id,
      invoice_number: invoiceNumber,
      invoice_type: invoiceType,
      invoice_date: invoiceDate,
      due_date: dueDate,
      subtotal,
      discount: 0,
      taxable_amount: subtotal,
      tax_rate_pct: tax.tax_rate_pct,
      tax_amount: tax.tax_amount,
      cgst: tax.cgst,
      sgst: tax.sgst,
      igst: tax.igst,
      other_charges: 0,
      round_off: 0,
      total_amount: invoiceMergeService.roundMoney(subtotal + tax.tax_amount),
      created_by: reqUser?.id || null,
      status: 'Unpaid',
    }, { transaction });

    const itemsByJob = new Map();
    for (const item of items) {
      if (!itemsByJob.has(item.part.job_card_id)) itemsByJob.set(item.part.job_card_id, []);
      itemsByJob.get(item.part.job_card_id).push(item);
    }

    for (const [jobCardId, jobItems] of itemsByJob.entries()) {
      const jobSubtotal = invoiceMergeService.roundMoney(jobItems.reduce((sum, item) => sum + item.amount, 0));
      const jobTax = invoiceMergeService.calculateTaxSplit(jobSubtotal, tax.tax_rate_pct, customer.gst_number);
      await InvoiceJobCard.create({
        invoice_id: invoice.id,
        job_card_id: jobCardId,
        subtotal: jobSubtotal,
        discount: 0,
        taxable_amount: jobSubtotal,
        tax_amount: jobTax.tax_amount,
        total_amount: invoiceMergeService.roundMoney(jobSubtotal + jobTax.tax_amount),
      }, { transaction });

      for (const item of jobItems) {
        const itemTax = invoiceMergeService.roundMoney((item.amount * tax.tax_rate_pct) / 100);
        await InvoiceItem.create({
          invoice_id: invoice.id,
          job_card_id: jobCardId,
          item_name: item.part.part_file_name,
          description: `${item.part.jobCard?.job_number || ''} · Qty ${item.qty}`.trim(),
          quantity: item.qty,
          unit: 'Nos',
          rate: item.rate,
          tax_rate: tax.tax_rate_pct,
          tax_amount: itemTax,
          amount: item.amount,
        }, { transaction });
        await item.part.update({
          unit_price: item.rate,
          charges_amount: item.amount,
          tax_invoice_id: invoice.id,
          billing_status: 'FULLY_INVOICED',
          status: item.part.status === 'Invoicing' ? 'Dispatch' : item.part.status,
          ...(item.part.status === 'Invoicing' ? { dispatch_status: 'ready_for_dispatch' } : {}),
        }, { transaction });
      }
      await syncJobCardFromParts(jobCardId, transaction);
    }

    const billingService = require('./billing.service');
    await billingService.applyCustomerAdvancesToInvoice(customer.id, invoice.id, { transaction });
    await billingService.recalculateCustomerOutstanding(customer.id, { transaction });
    await transaction.commit();

    const saved = await billingService.getInvoiceById(invoice.id);
    return {
      invoice: saved || {
        id: invoice.id,
        invoice_number: invoice.invoice_number,
        total_amount: invoice.total_amount,
      },
      job_card_ids: jobIds,
      partCount: parts.length,
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function invoiceParts(jobCardId, data, reqUser) {
  const jobCard = await JobCard.findByPk(jobCardId, {
    include: [{ model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name', 'gst_number'] }],
  });
  if (!jobCard) {
    const err = new Error('Job Card not found');
    err.status = 404;
    throw err;
  }

  const partIds = Array.isArray(data?.part_ids) ? data.part_ids.map((id) => parseInt(id, 10)).filter(Boolean) : [];
  const where = {
    job_card_id: jobCardId,
    status: { [Op.in]: INVOICEABLE_STATUSES },
    tax_invoice_id: null,
  };
  if (partIds.length) where.id = { [Op.in]: partIds };

  const parts = await JobCardPart.findAll({
    where,
    include: [{ model: JobCard, as: 'jobCard', attributes: ['id', 'job_number', 'customer_id'] }],
    order: [['part_index', 'ASC']],
  });
  if (!parts.length) {
    const err = new Error('Select completed or dispatch-ready parts that are not yet invoiced');
    err.status = 400;
    throw err;
  }
  if (partIds.length && parts.length !== partIds.length) {
    const err = new Error('All selected parts must be dispatch-ready or completed, and not already invoiced');
    err.status = 400;
    throw err;
  }

  const result = await createInvoiceForParts(parts, data, reqUser);
  return {
    ...result,
    parts: await listParts(jobCard.id),
  };
}

async function invoiceCombinedParts(data, reqUser) {
  const partIds = Array.isArray(data?.part_ids) ? data.part_ids.map((id) => parseInt(id, 10)).filter(Boolean) : [];
  if (!partIds.length) {
    const err = new Error('Select at least one completed part for the combined invoice');
    err.status = 400;
    throw err;
  }

  const parts = await JobCardPart.findAll({
    where: {
      id: { [Op.in]: partIds },
      status: { [Op.in]: INVOICEABLE_STATUSES },
      tax_invoice_id: null,
    },
    include: [{ model: JobCard, as: 'jobCard', attributes: ['id', 'job_number', 'customer_id'] }],
    order: [['job_card_id', 'ASC'], ['part_index', 'ASC']],
  });
  if (parts.length !== partIds.length) {
    const err = new Error('All selected parts must be dispatch-ready or completed, and not already invoiced');
    err.status = 400;
    throw err;
  }

  return createInvoiceForParts(parts, data, reqUser);
}

async function listInvoiceableParts({ search, page = 1, limit = 50 } = {}) {
  const where = {
    status: { [Op.in]: INVOICEABLE_STATUSES },
    tax_invoice_id: null,
  };
  const andClauses = [];
  if (search && String(search).trim()) {
    const term = `%${String(search).trim()}%`;
    andClauses.push({
      [Op.or]: [
        { part_file_name: { [Op.iLike]: term } },
        { order_no: { [Op.iLike]: term } },
        { nc_file: { [Op.iLike]: term } },
        { '$jobCard.job_number$': { [Op.iLike]: term } },
        { '$jobCard.customer.company_name$': { [Op.iLike]: term } },
        { '$jobCard.customer.name$': { [Op.iLike]: term } },
      ],
    });
  }
  if (andClauses.length) where[Op.and] = andClauses;

  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);
  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const { count, rows } = await JobCardPart.findAndCountAll({
    where,
    include: [{
      model: JobCard,
      as: 'jobCard',
      required: true,
      attributes: ['id', 'job_number', 'status', 'customer_id', 'material_name', 'thickness_mm', 'billing_status'],
      include: [{
        model: Customer,
        as: 'customer',
        required: false,
        attributes: ['id', 'name', 'company_name', 'gst_number'],
      }],
    }],
    order: [['job_card_id', 'DESC'], ['part_index', 'ASC'], ['id', 'ASC']],
    limit: safeLimit,
    offset: (safePage - 1) * safeLimit,
    distinct: true,
    subQuery: false,
  });

  return {
    total: count,
    page: safePage,
    limit: safeLimit,
    parts: rows.map((row) => {
      const formatted = formatPart(row);
      const job = row.jobCard;
      return {
        ...formatted,
        job_number: job?.job_number || null,
        job_status: job?.status || null,
        customer_id: job?.customer_id || job?.customer?.id || null,
        customer_name: job?.customer?.company_name || job?.customer?.name || null,
        customer_gst_number: job?.customer?.gst_number || null,
        material_name: formatted.material_name || job?.material_name || null,
        thickness_mm: formatted.thickness_mm ?? (job?.thickness_mm != null ? Number(job.thickness_mm) : null),
      };
    }),
  };
}

function workflowPartWhere(stage, tab) {
  if (stage === 'cutting-qc') {
    if (tab === 'passed') return { cutting_qc_status: 'passed' };
    if (tab === 'rejected') return { cutting_qc_status: 'rejected' };
    return {
      status: 'Cutting QC',
      [Op.or]: [{ cutting_qc_status: 'pending' }, { cutting_qc_status: null }],
    };
  }
  if (stage === 'bending') {
    if (tab === 'completed') {
      return {
        no_of_bends: { [Op.gt]: 0 },
        status: { [Op.in]: ['Bending QC', 'Dispatch', 'Completed'] },
      };
    }
    if (tab === 'in_progress') {
      return { status: 'Bending', no_of_bends: { [Op.gt]: 0 }, bending_qc_status: 'in_progress' };
    }
    if (tab === 'stopped') return { id: 0 };
    return {
      status: 'Bending',
      no_of_bends: { [Op.gt]: 0 },
      [Op.or]: [
        { bending_qc_status: null },
        { bending_qc_status: 'rejected' },
        { bending_qc_status: 'pending' },
      ],
    };
  }
  if (stage === 'bending-qc') {
    if (tab === 'passed') return { bending_qc_status: 'passed' };
    if (tab === 'rejected') return { bending_qc_status: 'rejected' };
    return { status: 'Bending QC' };
  }
  if (stage === 'extra-processes') {
    return { status: 'Extra Processes' };
  }
  if (stage === 'charges') {
    return { status: 'Charges' };
  }
  if (stage === 'dispatch') {
    if (tab === 'dispatched') return { status: 'Completed' };
    if (tab === 'ready_to_dispatch') return { status: 'Dispatch', dispatch_status: 'ready_to_dispatch' };
    return {
      status: 'Dispatch',
      [Op.or]: [{ dispatch_status: 'ready_for_dispatch' }, { dispatch_status: null }],
    };
  }
  return { id: 0 };
}

async function listWorkflowParts({ stage, tab, search, page = 1, limit = 25, start_date, end_date } = {}) {
  const where = workflowPartWhere(stage, tab);
  const andClauses = [];
  if (search && String(search).trim()) {
    const term = `%${String(search).trim()}%`;
    andClauses.push({
      [Op.or]: [
        { part_file_name: { [Op.iLike]: term } },
        { order_no: { [Op.iLike]: term } },
        { nc_file: { [Op.iLike]: term } },
        { '$jobCard.job_number$': { [Op.iLike]: term } },
        { '$jobCard.customer.company_name$': { [Op.iLike]: term } },
        { '$jobCard.customer.name$': { [Op.iLike]: term } },
      ],
    });
  }
  if (start_date || end_date) {
    const range = {};
    if (start_date) range[Op.gte] = new Date(`${start_date}T00:00:00.000Z`);
    if (end_date) range[Op.lte] = new Date(`${end_date}T23:59:59.999Z`);
    andClauses.push({ updated_at: range });
  }
  if (andClauses.length) where[Op.and] = andClauses;

  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100);
  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const { count, rows } = await JobCardPart.findAndCountAll({
    where,
    include: [{
      model: JobCard,
      as: 'jobCard',
      required: true,
      attributes: ['id', 'job_number', 'status', 'customer_id', 'material_name', 'thickness_mm', 'with_material'],
      include: [{ model: Customer, as: 'customer', required: false, attributes: ['id', 'name', 'company_name', 'cutting_rate'] }],
    }, {
      model: JobCardPartProcess,
      as: 'extraProcesses',
      required: false,
    }],
    order: [['job_card_id', 'DESC'], ['part_index', 'ASC'], ['id', 'ASC']],
    limit: safeLimit,
    offset: (safePage - 1) * safeLimit,
    distinct: true,
    subQuery: false,
  });

  let materialRatesByName = new Map();
  if (stage === 'charges' && rows.length) {
    const mats = await MaterialMaster.findAll({ attributes: ['material_name', 'material_rate'], raw: true });
    for (const m of mats) {
      if (m.material_name) {
        materialRatesByName.set(String(m.material_name).trim().toLowerCase(), Number(m.material_rate) || 0);
      }
    }
  }

  return {
    stage,
    tab,
    total: count,
    page: safePage,
    limit: safeLimit,
    parts: rows.map((row) => {
      const formatted = formatPart(row);
      const job = row.jobCard;
      const matName = formatted.material_name || job?.material_name || null;
      const thkMm = formatted.thickness_mm ?? (job?.thickness_mm != null ? Number(job.thickness_mm) : null);

      let costBreakdown = null;
      if (stage === 'charges') {
        const qty = Number(formatted.placed_qty || formatted.required_qty || 1);
        const unitWeightKg = Number(formatted.weight_kg || 0);
        const totalWeightKg = invoiceMergeService.roundMoney(unitWeightKg * qty);
        const matRate = matName ? (materialRatesByName.get(String(matName).trim().toLowerCase()) || 0) : 0;
        const materialCost = job?.with_material ? invoiceMergeService.roundMoney(totalWeightKg * matRate) : 0;

        const unitCutLenMm = Number(formatted.cutting_length_mm || 0);
        const totalCutLenMm = unitCutLenMm * qty;
        const cutRate = Number(job?.customer?.cutting_rate || 0);
        const thicknessVal = Number(thkMm || 0);
        const cuttingCost = invoiceMergeService.roundMoney(totalCutLenMm * thicknessVal * cutRate);

        const unitPierces = Number(formatted.pierces || 0);
        const totalPierces = unitPierces * qty;
        const punchCost = invoiceMergeService.roundMoney(totalPierces);

        const extraProcesses = formatted.extraProcesses || [];
        const extraProcessCost = invoiceMergeService.roundMoney(
          extraProcesses.reduce((sum, proc) => sum + Number(proc.amount || 0), 0)
        );

        const totalCharges = invoiceMergeService.roundMoney(materialCost + cuttingCost + punchCost + extraProcessCost);
        const suggestedUnitPrice = qty > 0 ? invoiceMergeService.roundMoney(totalCharges / qty) : totalCharges;

        costBreakdown = {
          qty,
          totalWeightKg,
          materialRate: matRate,
          materialCost,
          totalCutLenMm,
          cuttingRate: cutRate,
          cuttingCost,
          totalPierces,
          punchCost,
          bendingCost: 0,
          extraProcessCost,
          extraProcesses,
          totalCharges,
          suggestedUnitPrice,
        };
      }

      return {
        ...formatted,
        job_number: job?.job_number || null,
        job_status: job?.status || null,
        with_material: Boolean(job?.with_material),
        customer_name: job?.customer?.company_name || job?.customer?.name || null,
        material_name: matName,
        thickness_mm: thkMm,
        ...(costBreakdown ? { costBreakdown } : {}),
      };
    }),
  };
}

async function jobCardIdsWithParts() {
  const rows = await JobCardPart.findAll({
    attributes: ['job_card_id'],
    group: ['job_card_id'],
    raw: true,
  });
  return rows.map((row) => row.job_card_id);
}

async function jobCardIdsWithPartStatus(status) {
  const rows = await JobCardPart.findAll({
    attributes: ['job_card_id'],
    where: { status },
    group: ['job_card_id'],
    raw: true,
  });
  return rows.map((row) => row.job_card_id);
}

module.exports = {
  PART_STATUSES,
  formatPart,
  jobCardHasParts,
  listParts,
  searchParts,
  replacePartsFromReport,
  startPartsAfterCutting,
  syncJobCardFromParts,
  applyPartAction,
  bulkApplyPartAction,
  invoiceParts,
  invoiceCombinedParts,
  listInvoiceableParts,
  jobCardIdsWithPartStatus,
  jobCardIdsWithParts,
  listWorkflowParts,
};
