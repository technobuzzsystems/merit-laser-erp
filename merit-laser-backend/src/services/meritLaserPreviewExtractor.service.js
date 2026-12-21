const { PDFParse } = require('pdf-parse');
const sharp = require('sharp');
const storageService = require('./storage.service');

const SCALE = 2;

function groupByLineY(items, tolerance = 5) {
  const sorted = [...items].sort((a, b) => b.transform[5] - a.transform[5]);
  const lines = [];
  for (const item of sorted) {
    const str = String(item.str || '').trim();
    if (!str) continue;
    const y = item.transform[5];
    const x = item.transform[4];
    let line = lines.find((l) => Math.abs(l.y - y) <= tolerance);
    if (!line) {
      line = { y, items: [] };
      lines.push(line);
    }
    line.items.push({ str, x, y, width: item.width || 0 });
  }
  return lines;
}

/**
 * Extract cropped PNG thumbnails for each part row in a Merit Laser Production PDF.
 * Returns a Map<partIndex, file_path> (or empty Map if extraction is not applicable).
 */
async function extractPartPreviewImages(pdfBuffer, { jobNumber, parts = [] } = {}) {
  const result = new Map();
  if (!pdfBuffer || !parts.length) return result;

  const parser = new PDFParse({ data: pdfBuffer });
  try {
    const shot = await parser.getScreenshot({
      scale: SCALE,
      imageBuffer: true,
      imageDataUrl: false,
    });
    const doc = await parser.load();

    // Default PDF-space bounds for the Preview column; refined from Page 1 headers.
    let previewLeftPdfX = 96;
    let previewRightPdfX = 158;
    let materialColPdfX = 240;

    const rowBoxes = [];

    for (let pageIdx = 0; pageIdx < shot.pages.length; pageIdx += 1) {
      const pageShot = shot.pages[pageIdx];
      if (!pageShot?.data?.length) continue;

      const page = await doc.getPage(pageIdx + 1);
      const vp = page.getViewport({ scale: SCALE });
      const tc = await page.getTextContent();
      const lines = groupByLineY(tc.items);

      let minY = -Infinity;
      let maxY = Infinity;

      if (pageIdx === 0) {
        const partsHeading = lines.find((l) =>
          l.items.some((it) => /Parts\s*in\s*Sub\s*Nests/i.test(it.str))
        );
        if (partsHeading) {
          maxY = partsHeading.y - 2;
        }
        // Locate the "Preview", "Size X", and "Material" headers below "Parts in Sub Nests"
        const headerPreview = tc.items.find(
          (it) => /Preview/i.test(it.str) && it.transform[5] < maxY
        );
        const headerSizeX = tc.items.find(
          (it) => /Size\s*X/i.test(it.str) && it.transform[5] < maxY
        );
        const headerMaterial = tc.items.find(
          (it) => /^Material$/i.test(String(it.str).trim()) && it.transform[5] < maxY
        );
        if (headerPreview && headerSizeX) {
          previewLeftPdfX = headerPreview.transform[4] - 8;
          previewRightPdfX = headerSizeX.transform[4] - 8;
          // Push maxY below the header row
          maxY = Math.min(headerPreview.transform[5], headerSizeX.transform[5]) - 12;
        }
        if (headerMaterial) {
          materialColPdfX = headerMaterial.transform[4];
        }
      } else {
        // On Page 2+, exclude top logo/header area and bottom "PURE MATERIAL DATA"
        const topLogoCutoff = 760;
        maxY = topLogoCutoff;
        const pureMatLine = lines.find((l) =>
          l.items.some((it) => /PURE\s*MATERIAL\s*DATA/i.test(it.str))
        );
        if (pureMatLine) {
          minY = pureMatLine.y + 8;
        }
      }

      // Stop above "EFFICIENCY :" footer if present on the page
      const effLine = lines.find((l) =>
        l.items.some((it) => /EFFICIENCY\s*:/i.test(it.str)) && l.y < maxY
      );
      if (effLine && effLine.y > minY) {
        minY = effLine.y + 8;
      }

      // Each part row has a Material cell (e.g. "Steel") near materialColPdfX
      const rowCenters = [];
      for (const item of tc.items) {
        const str = String(item.str || '').trim();
        const x = item.transform[4];
        const y = item.transform[5];
        if (y >= maxY || y <= minY) continue;
        if (Math.abs(x - materialColPdfX) <= 35 && /^(Steel|SS|MS|GI|AL|Aluminum|Aluminium|Brass|Copper|[A-Za-z]{2,15})$/i.test(str)) {
          if (!rowCenters.some((cy) => Math.abs(cy - y) <= 12)) {
            rowCenters.push(y);
          }
        }
      }
      rowCenters.sort((a, b) => b - a); // Top-to-bottom in PDF space

      const imgBuffer = Buffer.from(pageShot.data);
      const imgWidth = pageShot.width;
      const imgHeight = pageShot.height;

      const [leftPxRaw] = vp.convertToViewportPoint(previewLeftPdfX, 0);
      const [rightPxRaw] = vp.convertToViewportPoint(previewRightPdfX, 0);
      const cropLeft = Math.max(0, Math.floor(Math.min(leftPxRaw, rightPxRaw)));
      const cropWidth = Math.min(imgWidth - cropLeft, Math.max(24, Math.ceil(Math.abs(rightPxRaw - leftPxRaw))));

      for (let r = 0; r < rowCenters.length; r += 1) {
        const centerPdfY = rowCenters[r];
        const [, centerPxY] = vp.convertToViewportPoint(previewLeftPdfX, centerPdfY);
        const halfRowPx = 42;
        const cropTop = Math.max(0, Math.floor(centerPxY - halfRowPx));
        const cropHeight = Math.min(imgHeight - cropTop, halfRowPx * 2);

        if (cropWidth > 10 && cropHeight > 10) {
          rowBoxes.push({ imgBuffer, cropLeft, cropTop, cropWidth, cropHeight });
        }
      }
    }

    const safeJob = String(jobNumber || 'job').replace(/[^A-Za-z0-9_-]/g, '_');
    const count = Math.min(parts.length, rowBoxes.length);
    for (let i = 0; i < count; i += 1) {
      const part = parts[i];
      const box = rowBoxes[i];
      const partIdx = parseInt(part.no ?? part.part_index ?? i + 1, 10) || i + 1;

      const cropped = await sharp(box.imgBuffer)
        .extract({
          left: box.cropLeft,
          top: box.cropTop,
          width: box.cropWidth,
          height: box.cropHeight,
        })
        .png()
        .toBuffer();

      const key = `job-cards/${safeJob}/part-previews/${Date.now()}-part-${partIdx}.png`;
      const uploaded = await storageService.uploadFile({
        buffer: cropped,
        key,
        contentType: 'image/png',
      });
      result.set(partIdx, uploaded.file_path);
    }

    return result;
  } catch (err) {
    console.warn('[MeritLaserPreviewExtractor] Failed to extract part previews:', err.message);
    return result;
  } finally {
    await parser.destroy();
  }
}

module.exports = {
  extractPartPreviewImages,
};
