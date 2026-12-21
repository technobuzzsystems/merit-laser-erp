const normalizer = require('./productionReportNormalizer.service');

/**
 * Detect whether extracted PDF/OCR text matches the MERIT LASER TECH nesting report layout.
 */
function isMeritLaserReport(text) {
  if (!text) return false;
  const s = String(text);
  const hasOrder = /\bOrder\s*:/i.test(s);
  const hasSubNests = /Sub\s*Nests\s*in\s*Order/i.test(s);
  const hasPartsTable = /Parts\s*in\s*Sub\s*Nests/i.test(s);
  const hasPureMaterial = /PURE\s*MATERIAL\s*DATA/i.test(s);
  return (hasSubNests && hasPartsTable) || (hasOrder && hasPartsTable) || (hasSubNests && hasPureMaterial);
}

function parseWrappedNumber(str) {
  if (str == null) return null;
  const cleaned = String(str).replace(/\s+/g, '').replace(/,/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseDurationToSeconds(str) {
  if (!str) return 0;
  const parts = String(str).trim().split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function parseOrderHeader(text) {
  const orderMatch = text.match(/Order:\s*([A-Za-z0-9_\-\/]+)/i);
  const dateMatch = text.match(/Date:\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}(?:[,\s]+\d{1,2}:\d{2}(?::\d{2})?)?)/i);
  const effMatch = text.match(/EFFICIENCY\s*:\s*([\d.]+)\s*%/i);
  const machineMatch = text.match(/MACHINE\s*:\s*([A-Za-z0-9_\-]+)/i);
  const sheetsMatch = text.match(/TOTAL\s+NUMBER\s+OF\s+SHEETS\s*:\s*(\d+)/i);
  const subnestsMatch = text.match(/TOTAL\s+NUMBER\s+OF\s+SUBNESTS\s*:\s*(\d+)/i);
  const placedPartsMatch = text.match(/TOTAL\s+PLACED\s+PARTS\s*:\s*(\d+)/i);
  const cutLenMatch = text.match(/TOTAL\s+ORDER\s+CUTTING\s+LENGTH\s*:\s*([\d.]+)/i);
  const markLenMatch = text.match(/TOTAL\s+ORDER\s+MARKING\s+LENGTH\s*:\s*([\d.]+)/i);
  const piercingMatch = text.match(/TOTAL\s+ORDER\s+PIERCING\s*:\s*(\d+)/i);
  const timeMatch = text.match(/TOTAL\s+ORDER\s+TIME\s*:\s*(\d{1,2}:\d{2}(?::\d{2})?)/i);

  let parsedDate = null;
  if (dateMatch && dateMatch[1]) {
    const raw = dateMatch[1].replace(',', ' ').trim();
    const d = normalizer.parseReportDate(raw);
    if (d) parsedDate = d.toISOString();
  }

  return {
    orderNo: orderMatch ? orderMatch[1].trim() : null,
    reportDate: parsedDate,
    rawDate: dateMatch ? dateMatch[1].trim() : null,
    efficiencyPct: effMatch ? parseFloat(effMatch[1]) : null,
    machine: machineMatch ? machineMatch[1].trim() : null,
    totalSheets: sheetsMatch ? parseInt(sheetsMatch[1], 10) : 1,
    totalSubNests: subnestsMatch ? parseInt(subnestsMatch[1], 10) : 1,
    totalPlacedParts: placedPartsMatch ? parseInt(placedPartsMatch[1], 10) : null,
    totalCuttingLengthMm: cutLenMatch ? parseFloat(cutLenMatch[1]) : null,
    totalMarkingLengthMm: markLenMatch ? parseFloat(markLenMatch[1]) : null,
    totalPiercing: piercingMatch ? parseInt(piercingMatch[1], 10) : null,
    totalTimeFormatted: timeMatch ? timeMatch[1].trim() : null,
    totalTimeSeconds: timeMatch ? parseDurationToSeconds(timeMatch[1].trim()) : 0,
  };
}

function parsePureMaterialData(text) {
  const idx = text.search(/PURE\s*MATERIAL\s*DATA/i);
  if (idx < 0) return null;
  const tail = text.slice(idx);
  const match = tail.match(
    /\b([A-Za-z][A-Za-z0-9\-\s]*?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)/
  );
  if (!match) return null;

  return {
    material: match[1].trim(),
    thicknessMm: parseFloat(match[2]),
    efficiencyPct: parseFloat(match[3]),
    skeletonPct: parseFloat(match[4]),
    partWeightKg: parseFloat(match[5]),
    leftWeightKg: parseFloat(match[6]),
    totalWeightKg: parseFloat(match[7]),
  };
}

function parseSubNestsSection(text) {
  const start = text.search(/Sub\s*Nests\s*in\s*Order\s*:/i);
  const end = text.search(/Parts\s*in\s*Sub\s*Nests\s*:/i);
  if (start < 0) return [];
  const section = end > start ? text.slice(start, end) : text.slice(start, start + 1500);
  // Collapse whitespace so wrapped numbers like "81740.5\n4", "28800\n.74", or "1105\n41.2\n8" rejoin cleanly
  // without merging two separate columns like "28800.74\n1105".
  const compact = section
    .replace(/\r\n?/g, '\n')
    .replace(/(\d)[ \t]*\n[ \t]*(\.\d+)/g, '$1$2')
    .replace(/(^|\s)(\d{3,4})[ \t]*\n[ \t]*(\d{2}\.\d)\b/g, '$1$2$3')
    .replace(/(\d+\.\d)[ \t]*\n[ \t]*(\d)\b/g, '$1$2')
    .replace(/([A-Za-z0-9])[\uFFFD\u2013\u2014\-][ \t]*\n[ \t]*([A-Za-z0-9])/g, '$1-$2')
    .replace(/[\uFFFD]/g, '-')
    .replace(/\s+/g, ' ');

  const subNests = [];
  const rowRegex = /\b(\d+)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+([A-Za-z][A-Za-z0-9\-]*)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+)\s+([A-Za-z0-9_\-]+)\s+(\d+(?:\.\d+)?)/g;
  let m;
  while ((m = rowRegex.exec(compact)) !== null) {
    subNests.push({
      no: parseInt(m[1], 10),
      sizeX: parseFloat(m[2]),
      sizeY: parseFloat(m[3]),
      material: m[4].replace(/-+$/, '').trim(),
      thicknessMm: parseFloat(m[5]),
      totalCuttingLengthMm: parseFloat(m[6]),
      piercing: parseInt(m[7], 10),
      markingLengthMm: parseFloat(m[8]),
      processLengthMm: parseFloat(m[9]),
      qty: parseInt(m[10], 10),
      ncFile: m[11].trim(),
      efficiencyPct: parseFloat(m[12]),
    });
  }
  return subNests;
}

/**
 * Parse the "Parts in Sub Nests:" table across all pages.
 * Handles wrapped row indices ("1\n0" -> "10") and wrapped part names ("P23T1B01\n0152-\n3MM-Q1").
 */
function parsePartsSection(text) {
  const start = text.search(/Parts\s*in\s*Sub\s*Nests\s*:/i);
  if (start < 0) return [];
  let section = text.slice(start);
  // Page 2 repeats the EFFICIENCY header, so only PURE MATERIAL DATA ends the parts table.
  const stopIdx = section.search(/PURE\s*MATERIAL\s*DATA/i);
  if (stopIdx > 0) {
    section = section.slice(0, stopIdx);
  }
  section = section
    .replace(/--\s*\d+\s+of\s+\d+\s*--/g, '\n')
    .replace(/EFFICIENCY\s*:[\s\S]*?TOTAL\s+ORDER\s+TIME\s*:\s*\d{1,2}:\d{2}(?::\d{2})?/gi, '\n');

  // Strip the table header block up to "No of\nbends" or "No of bends"
  const headerEnd = section.match(/No\s*of\s*\n?\s*bends/i);
  if (headerEnd) {
    section = section.slice(headerEnd.index + headerEnd[0].length);
  }

  // Normalize wrapped 2-digit row numbers like "1\n0" -> "10", "1\n8" -> "18" at line starts
  section = section
    .replace(/(\n|^)\s*(\d)\s*\n\s*(\d)\s*\n/g, '$1$2$3 ')
    .replace(/==End of OCR for page \d+==[\s\S]*?==Start of OCR for page \d+==/g, '\n')
    .replace(/([A-Za-z0-9\-])\s*\n\s*([A-Za-z0-9\-]+-[A-Za-z0-9\-]+)/g, '$1$2');

  const compact = section.replace(/\s+/g, ' ').trim();

  // Match each part row ending with:
  // sizeX sizeY material thk reqQty placedQty weight cutLen markLen pierces totalProcessLen noOfBends
  const rowRegex = /\b(\d{1,3})\s+([A-Za-z0-9][A-Za-z0-9_\-\/\s]{1,45}?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(Steel|SS|MS|GI|AL|Aluminum|Aluminium|Brass|Copper|[A-Za-z]{2,15})\s+(\d+(?:\.\d+)?)\s+(\d+)\s+(\d+)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+)\s+(\d+(?:\.\d+)?)\s+(\d+)\b/gi;

  const parts = [];
  let m;
  while ((m = rowRegex.exec(compact)) !== null) {
    const partName = m[2].replace(/\s+/g, '').trim();
    parts.push({
      no: parseInt(m[1], 10),
      partFileName: partName,
      sizeX: parseFloat(m[3]),
      sizeY: parseFloat(m[4]),
      material: m[5].trim(),
      thicknessMm: parseFloat(m[6]),
      requiredQty: parseInt(m[7], 10),
      placedQty: parseInt(m[8], 10),
      weightKg: parseFloat(m[9]),
      cuttingLengthMm: parseFloat(m[10]),
      markingLengthMm: parseFloat(m[11]),
      pierces: parseInt(m[12], 10),
      totalProcessLengthMm: parseFloat(m[13]),
      noOfBends: parseInt(m[14], 10),
    });
  }

  return parts;
}

function extractMeritLaserReportFields(text, report, confidence) {
  const header = parseOrderHeader(text);
  const subNests = parseSubNestsSection(text);
  const parts = parsePartsSection(text);
  const pureMaterial = parsePureMaterialData(text);

  const primaryNest = subNests[0] || null;
  const materialName = (pureMaterial?.material || primaryNest?.material || parts[0]?.material || 'Steel').trim();
  const thicknessMm = pureMaterial?.thicknessMm ?? primaryNest?.thicknessMm ?? parts[0]?.thicknessMm ?? 0;

  report.tradeName = 'MERIT LASER TECH';
  report.jobNo = header.orderNo || primaryNest?.ncFile || null;
  report.plateName = primaryNest?.ncFile || null;
  if (header.reportDate) {
    report.buildTime = header.reportDate;
    confidence.buildTime = 0.95;
  }

  report.material.materialName = materialName;
  report.material.thickness = thicknessMm;
  report.material.numOfSheet = header.totalSheets || 1;
  if (primaryNest) {
    report.material.sheetSize = { length: primaryNest.sizeX, width: primaryNest.sizeY };
    confidence['material.sheetSize'] = 0.95;
  } else {
    report.material.sheetSize = { length: 0, width: 0 };
  }

  report.production.utilization = header.efficiencyPct ?? pureMaterial?.efficiencyPct ?? primaryNest?.efficiencyPct ?? null;
  report.production.scrapRate = pureMaterial?.skeletonPct ?? (report.production.utilization != null ? Number((100 - report.production.utilization).toFixed(2)) : null);
  report.production.nestedWeight = pureMaterial?.leftWeightKg ?? null;

  const cutLenMm = header.totalCuttingLengthMm ?? primaryNest?.totalCuttingLengthMm ?? 0;
  report.production.cutLength = Number((cutLenMm / 1000).toFixed(4));
  report.production.punchNum = header.totalPiercing ?? primaryNest?.piercing ?? 0;
  report.production.totalTime = header.totalTimeFormatted || null;
  report.production.cuttingTime = header.totalTimeFormatted || null;
  report.production.punchTime = null;

  confidence['material.materialName'] = 0.95;
  confidence['material.thickness'] = 0.95;
  confidence['production.cutLength'] = 0.95;
  confidence['production.punchNum'] = 0.95;

  report.meritLaser = {
    header,
    subNests,
    parts,
    pureMaterial,
  };
}

module.exports = {
  isMeritLaserReport,
  extractMeritLaserReportFields,
  parseOrderHeader,
  parseSubNestsSection,
  parsePartsSection,
  parsePureMaterialData,
};
