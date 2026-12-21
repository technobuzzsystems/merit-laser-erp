const { Op } = require('sequelize');
const {
  ProductionReport,
  ProductionReportPart,
  JobCard,
  JobCardProcess,
  JobCardAttachment,
  Customer,
  Machine,
  User,
  Role,
  sequelize,
} = require('../models');
const storageService = require('./storage.service');
const { sanitizeFilename } = require('../utils/storageHelpers');
const { generateFlatCode } = require('../utils/codeHelpers');
const { generateJobNumber } = require('../utils/jobCardHelpers');
const { parseProductionReportFile } = require('./productionReportParser.service');
const { validateProductionReportUpload } = require('../validations/productionReport.validation');
const { assertCustomerNotBlocked } = require('./customerBlock.service');

function buildBatchStorageKey(filename) {
  const safe = sanitizeFilename(filename || 'production-report.pdf');
  return `production-batches/${Date.now()}-${safe}`;
}

async function findMatchingMachine(machineCode) {
  if (!machineCode) return null;
  const code = String(machineCode).trim();
  return Machine.findOne({
    where: {
      [Op.or]: [
        { machine_code: { [Op.iLike]: code } },
        { name: { [Op.iLike]: `%${code}%` } },
      ],
    },
    attributes: ['id', 'machine_code', 'name'],
  });
}

async function parseBatchFiles(files = []) {
  if (!files || files.length === 0) {
    const err = new Error('Please upload at least one Production PDF file.');
    err.status = 400;
    throw err;
  }

  const results = [];
  for (const file of files) {
    const validationErrors = validateProductionReportUpload(file);
    if (validationErrors.length > 0) {
      const first = validationErrors[0];
      const err = new Error(`${file.originalname}: ${first.message}`);
      err.code = first.code;
      err.status = 400;
      throw err;
    }

    const parsed = await parseProductionReportFile(file.buffer, file.originalname);
    if (parsed.error && !parsed.data?.meritLaser) {
      const err = new Error(`${file.originalname}: ${parsed.error}`);
      err.code = parsed.code;
      err.status = 422;
      throw err;
    }

    const storageKey = buildBatchStorageKey(file.originalname);
    const uploaded = await storageService.uploadFile({
      buffer: file.buffer,
      key: storageKey,
      contentType: file.mimetype,
    });

    const merit = parsed.data?.meritLaser || {};
    const matchedMachine = await findMatchingMachine(merit.header?.machine);

    results.push({
      originalFilename: file.originalname,
      mimeType: file.mimetype,
      fileSize: uploaded.size,
      sourceFilePath: uploaded.file_path,
      parsingMethod: parsed.parsingMethod || null,
      report: parsed.data || null,
      header: merit.header || {},
      subNests: merit.subNests || [],
      parts: merit.parts || [],
      pureMaterial: merit.pureMaterial || null,
      matchedMachine,
      rawTextPreview: parsed.rawTextPreview || null,
    });
  }

  return { files: results };
}

function nextJobNumberFrom(baseJobNumber, offset) {
  if (offset === 0) return baseJobNumber;
  const match = String(baseJobNumber).match(/^(.*?)(\d+)$/);
  if (!match) return `${baseJobNumber}-${offset + 1}`;
  const prefix = match[1];
  const numStr = match[2];
  const nextNum = String(parseInt(numStr, 10) + offset).padStart(numStr.length, '0');
  return `${prefix}${nextNum}`;
}

async function resolveDefaultProgrammer(programmerUserId, reqUser) {
  if (programmerUserId) {
    const u = await User.findByPk(parseInt(programmerUserId, 10));
    if (u) return u;
  }
  if (reqUser?.id) {
    const u = await User.findByPk(reqUser.id);
    if (u) return u;
  }
  const designer = await User.findOne({
    where: { status: 'Active' },
    include: [{ model: Role, as: 'roleRecord', where: { role_code: 'DESIGNER' } }],
  });
  return designer || null;
}

async function confirmBatch(payload, reqUser) {
  const {
    job_card_id,
    machine_no = null,
    batches = [],
  } = payload || {};

  if (!job_card_id) {
    const err = new Error('Select an existing Job Card before attaching the Production PDF.');
    err.status = 400;
    throw err;
  }
  if (!Array.isArray(batches) || batches.length === 0) {
    const err = new Error('At least one parsed PDF batch is required.');
    err.status = 400;
    throw err;
  }
  if (batches.length > 1) {
    const err = new Error('Attach one Production PDF to one Job Card.');
    err.status = 400;
    throw err;
  }

  const jobCard = await JobCard.findByPk(parseInt(job_card_id, 10), {
    include: [{ model: Customer, as: 'customer' }],
  });
  if (!jobCard) {
    const err = new Error('Job Card not found.');
    err.status = 404;
    throw err;
  }
  if (jobCard.customer) assertCustomerNotBlocked(jobCard.customer);
  if (jobCard.cutting_started_at) {
    const err = new Error('Production PDF can be attached only before cutting starts.');
    err.status = 400;
    throw err;
  }

  const jobCardPartService = require('./jobCardPart.service');
  const batch = batches[0];
  const header = batch.header || {};
  const subNests = Array.isArray(batch.subNests) ? batch.subNests : [];
  const primaryNest = subNests[0] || {};
  const pureMaterial = batch.pureMaterial || {};
  const parts = Array.isArray(batch.parts) ? batch.parts.filter((p) => p.selected !== false) : [];

  if (parts.length === 0) {
    const err = new Error(`No parts selected in ${batch.originalFilename || 'uploaded PDF'}.`);
    err.status = 400;
    throw err;
  }

  const materialName = (pureMaterial.material || primaryNest.material || parts[0]?.material || jobCard.material_name || 'Steel').trim();
  const thicknessVal = pureMaterial.thicknessMm ?? primaryNest.thicknessMm ?? parts[0]?.thicknessMm ?? jobCard.thickness_mm ?? 0;
  const sheetSizeStr = primaryNest.sizeX && primaryNest.sizeY ? `${primaryNest.sizeX} x ${primaryNest.sizeY}` : '0 x 0';
  const cutLenMm = Number(header.totalCuttingLengthMm ?? primaryNest.totalCuttingLengthMm ?? 0);
  const batchMachineId = batch.machine_no ? parseInt(batch.machine_no, 10) : (machine_no ? parseInt(machine_no, 10) : jobCard.machine_no);

  const transaction = await sequelize.transaction();
  try {
    const reportRecord = await ProductionReport.create({
      report_code: await generateFlatCode(ProductionReport, 'report_code', 'PRD'),
      job_card_id: jobCard.id,
      build_time: header.reportDate ? new Date(header.reportDate) : new Date(),
      trade_name: 'MERIT LASER TECH',
      job_num: header.orderNo || primaryNest.ncFile || jobCard.job_number,
      client_name: jobCard.customer?.company_name || jobCard.customer?.name || null,
      plate_num: primaryNest.ncFile || null,
      material_name: materialName,
      thickness: `${thicknessVal}mm`,
      sheet_size: sheetSizeStr,
      num_of_sheets: header.totalSheets || 1,
      utilization_rate: header.efficiencyPct ?? pureMaterial.efficiencyPct ?? null,
      scrap_rate: pureMaterial.skeletonPct ?? null,
      waste_weight_kg: pureMaterial.leftWeightKg ?? null,
      cut_length_m: Number((cutLenMm / 1000).toFixed(3)),
      cutting_time_seconds: header.totalTimeSeconds || 0,
      punch_num: header.totalPiercing ?? primaryNest.piercing ?? 0,
      punch_time_seconds: 0,
      total_time_seconds: header.totalTimeSeconds || 0,
      parsing_method: batch.parsingMethod || 'pdf-text',
      parsing_status: 'CONFIRMED',
      original_filename: batch.originalFilename || null,
      file_mime_type: batch.mimeType || 'application/pdf',
      source_file_path: batch.sourceFilePath || null,
      parsed_payload: batch.report || { header, subNests, parts, pureMaterial },
      created_by: reqUser?.id || null,
      order_no: header.orderNo || null,
      nc_file: primaryNest.ncFile || null,
      machine_code: header.machine || null,
      marking_length_mm: header.totalMarkingLengthMm ?? primaryNest.markingLengthMm ?? null,
      part_weight_kg: pureMaterial.partWeightKg ?? null,
      left_weight_kg: pureMaterial.leftWeightKg ?? null,
      total_weight_kg: pureMaterial.totalWeightKg ?? null,
      total_placed_parts: header.totalPlacedParts ?? parts.reduce((s, p) => s + (parseInt(p.placedQty, 10) || 0), 0),
    }, { transaction });

    if (batch.sourceFilePath) {
      await JobCardAttachment.create({
        job_card_id: jobCard.id,
        attachment_type: 'PRODUCTION_REPORT',
        filename: sanitizeFilename(batch.originalFilename || 'production-report.pdf'),
        file_path: batch.sourceFilePath,
        file_size: batch.fileSize || 0,
        uploaded_by: reqUser?.id || null,
      }, { transaction });
    }

    const saved = await jobCardPartService.replacePartsFromReport(jobCard, reportRecord, parts, transaction);
    const totalQty = saved.totalQty;
    const totalBends = parts.reduce((sum, part) => sum + ((parseInt(part.noOfBends, 10) || 0) * (parseInt(part.placedQty, 10) || 0)), 0);

    await JobCardProcess.destroy({ where: { job_card_id: jobCard.id }, transaction });
    await JobCardProcess.bulkCreate([
      { job_card_id: jobCard.id, particular: 'Job Qty', required_qty: totalQty, actual_qty: 0 },
      { job_card_id: jobCard.id, particular: 'Bending Stroke', required_qty: totalBends, actual_qty: 0 },
      { job_card_id: jobCard.id, particular: 'Welding Qty', required_qty: 0, actual_qty: 0 },
      { job_card_id: jobCard.id, particular: 'Buffing Qty', required_qty: 0, actual_qty: 0 },
    ], { transaction });

    if (batchMachineId) {
      await jobCard.update({ machine_no: batchMachineId }, { transaction });
    }

    await transaction.commit();
    return {
      jobCardId: jobCard.id,
      jobNumber: jobCard.job_number,
      productionReportId: reportRecord.id,
      reportCode: reportRecord.report_code,
      orderNo: reportRecord.order_no,
      ncFile: reportRecord.nc_file,
      partCount: saved.parts.length,
      totalQty,
      parts: saved.parts,
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function listBatches({ limit = 25, page = 1 } = {}) {
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100);
  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const offset = (safePage - 1) * safeLimit;

  const { count, rows } = await ProductionReport.findAndCountAll({
    where: {
      order_no: { [Op.ne]: null },
    },
    include: [
      {
        model: ProductionReportPart,
        as: 'parts',
        include: [{ model: JobCard, as: 'jobCard', attributes: ['id', 'job_number', 'status'] }],
      },
    ],
    order: [['id', 'DESC']],
    limit: safeLimit,
    offset,
  });

  return { total: count, page: safePage, limit: safeLimit, batches: rows };
}

module.exports = {
  parseBatchFiles,
  confirmBatch,
  listBatches,
};
