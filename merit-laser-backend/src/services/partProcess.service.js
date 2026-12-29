const { Op } = require('sequelize');
const {
  JobCard,
  JobCardPart,
  ProcessMaster,
  JobCardPartProcess,
  sequelize,
} = require('../models');

function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

function formatPartProcess(row) {
  const plain = row.get ? row.get({ plain: true }) : row;
  return {
    id: plain.id,
    job_card_part_id: plain.job_card_part_id,
    process_master_id: plain.process_master_id || null,
    process_name: plain.process_name,
    sequence_order: Number(plain.sequence_order || 1),
    status: plain.status || 'Pending',
    rate: Number(plain.rate || 0),
    rate_type: plain.rate_type || 'per_unit',
    amount: Number(plain.amount || 0),
    started_at: plain.started_at || null,
    completed_at: plain.completed_at || null,
    completed_by: plain.completed_by || null,
    remarks: plain.remarks || null,
  };
}

async function listProcessMasters() {
  return ProcessMaster.findAll({
    where: { is_active: true },
    order: [['is_system', 'DESC'], ['name', 'ASC']],
  });
}

async function createProcessMaster(data, reqUser) {
  const name = String(data?.name || '').trim();
  if (!name) {
    throw Object.assign(new Error('Process name is required'), { status: 400 });
  }
  const existing = await ProcessMaster.findOne({
    where: { name: { [Op.iLike]: name } },
  });
  if (existing) {
    throw Object.assign(new Error(`Process "${existing.name}" already exists`), { status: 400 });
  }
  const defaultRate = roundMoney(data?.default_rate ?? 0);
  const rateType = data?.rate_type === 'fixed' ? 'fixed' : 'per_unit';
  return ProcessMaster.create({
    name,
    default_rate: defaultRate < 0 ? 0 : defaultRate,
    rate_type: rateType,
    is_system: false,
    is_active: true,
    created_by: reqUser?.id || null,
  });
}

async function savePartFlow(jobCardId, partId, rawProcesses, syncJobCardFromParts, options = {}) {
  const jobCard = await JobCard.findByPk(jobCardId);
  if (!jobCard) {
    throw Object.assign(new Error('Job Card not found'), { status: 404 });
  }
  const part = await JobCardPart.findOne({ where: { id: partId, job_card_id: jobCardId } });
  if (!part) {
    throw Object.assign(new Error('Part not found on this Job Card'), { status: 404 });
  }
  if (part.status === 'Completed' || part.tax_invoice_id) {
    throw Object.assign(new Error('Cannot change flow for an invoiced or completed part'), { status: 400 });
  }

  const list = Array.isArray(rawProcesses) ? rawProcesses : [];
  const qty = Number(part.placed_qty || part.required_qty || 1);

  return sequelize.transaction(async (transaction) => {
    const existingRows = await JobCardPartProcess.findAll({
      where: { job_card_part_id: part.id },
      transaction,
    });
    const existingById = new Map(existingRows.map((row) => [row.id, row]));
    const keepIds = new Set();

    for (let i = 0; i < list.length; i += 1) {
      const item = list[i] || {};
      const processName = String(item.process_name || item.name || '').trim();
      if (!processName) continue;

      const rate = Math.max(0, roundMoney(item.rate ?? item.default_rate ?? 0));
      const rateType = item.rate_type === 'fixed' ? 'fixed' : 'per_unit';
      const amount = rateType === 'fixed' ? rate : roundMoney(rate * qty);
      const sequenceOrder = i + 1;

      const existing = item.id ? existingById.get(Number(item.id)) : null;
      if (existing) {
        keepIds.add(existing.id);
        await existing.update({
          process_master_id: item.process_master_id || existing.process_master_id || null,
          process_name: processName,
          sequence_order: sequenceOrder,
          rate,
          rate_type: rateType,
          amount,
          remarks: item.remarks !== undefined ? item.remarks : existing.remarks,
        }, { transaction });
      } else {
        const created = await JobCardPartProcess.create({
          job_card_part_id: part.id,
          process_master_id: item.process_master_id || null,
          process_name: processName,
          sequence_order: sequenceOrder,
          status: 'Pending',
          rate,
          rate_type: rateType,
          amount,
          remarks: item.remarks || null,
        }, { transaction });
        keepIds.add(created.id);
      }
    }

    const toDelete = existingRows.filter((row) => !keepIds.has(row.id) && row.status !== 'Completed').map((row) => row.id);
    if (toDelete.length) {
      await JobCardPartProcess.destroy({ where: { id: { [Op.in]: toDelete } }, transaction });
    }

    const updatedRows = await JobCardPartProcess.findAll({
      where: { job_card_part_id: part.id },
      order: [['sequence_order', 'ASC'], ['id', 'ASC']],
      transaction,
    });
    const hasPending = updatedRows.some((row) => row.status !== 'Completed');
    const skipBending = options?.skip_bending !== undefined ? Boolean(options.skip_bending) : Boolean(part.skip_bending);

    const partUpdates = {};
    if (options?.skip_bending !== undefined) {
      partUpdates.skip_bending = skipBending;
    }

    if (part.status === 'Bending' && skipBending) {
      partUpdates.status = hasPending ? 'Extra Processes' : 'Charges';
    } else if (part.status === 'Charges' && hasPending) {
      partUpdates.status = 'Extra Processes';
    } else if (part.status === 'Extra Processes' && !hasPending) {
      partUpdates.status = 'Charges';
    }

    if (Object.keys(partUpdates).length > 0) {
      await part.update(partUpdates, { transaction });
    }

    if (typeof syncJobCardFromParts === 'function') {
      await syncJobCardFromParts(jobCardId, transaction);
    }

    return updatedRows.map(formatPartProcess);
  });
}

module.exports = {
  formatPartProcess,
  listProcessMasters,
  createProcessMaster,
  savePartFlow,
};
