const zlib = require('node:zlib');
const { PNG } = require('pngjs');

const STATUS_LABELS = {
  PENDING: 'Pending',
  UNDER_REVIEW: 'Under Review',
  VERIFIED: 'Verified',
  FLAGGED: 'Flagged',
  REJECTED: 'Rejected',
};

function formatStatusLabel(status) {
  return STATUS_LABELS[status] || status || 'Pending';
}

function escapePdfText(str) {
  return String(str || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLines(text, maxChars = 84) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const out = [];
  let line = '';
  for (const word of words) {
    if (!line) {
      line = word;
    } else if (`${line} ${word}`.length <= maxChars) {
      line = `${line} ${word}`;
    } else {
      out.push(line);
      line = word;
    }
  }
  if (line) out.push(line);
  return out.length > 0 ? out : [''];
}

function extractQrRgbImage(qrDataUrl) {
  if (!qrDataUrl || !qrDataUrl.includes('base64,')) return null;
  try {
    const base64 = qrDataUrl.split('base64,')[1];
    const pngBuf = Buffer.from(base64, 'base64');
    const parsed = PNG.sync.read(pngBuf);
    const rgb = Buffer.alloc(parsed.width * parsed.height * 3);
    for (let i = 0, j = 0; i < parsed.data.length; i += 4, j += 3) {
      rgb[j] = parsed.data[i];
      rgb[j + 1] = parsed.data[i + 1];
      rgb[j + 2] = parsed.data[i + 2];
    }
    return {
      width: parsed.width,
      height: parsed.height,
      deflatedRgb: zlib.deflateSync(rgb),
    };
  } catch {
    return null;
  }
}

/**
 * Pure-Node PDF 1.4 verification report generator with embedded QR image (via pngjs + zlib).
 */
function buildNativePdfBuffer(hydrated) {
  const qrImage = extractQrRgbImage(hydrated.qr_data_url);
  const ops = [];

  // Page dimensions: Letter/A4 612 x 792 pt
  // Outer border
  ops.push('q', '0.84 0.87 0.91 RG', '1 w', '32 32 548 728 re S', 'Q');

  // Top Header Bar
  ops.push('q', '0.11 0.31 0.85 rg', '32 706 548 54 re f', 'Q');
  ops.push('BT', '/F2 15 Tf', '1 1 1 rg', '46 736 Td', '(JobVerify AI - Official Verification Report) Tj');
  ops.push(
    '/F1 9 Tf',
    '0.86 0.92 1 rg',
    '0 -16 Td',
    `(${escapePdfText(`Generated: ${new Date().toISOString()}  |  Coverage: Bangladesh (64 Districts)`)}) Tj`,
    'ET'
  );

  let y = 690;

  if (hydrated.isTestData) {
    ops.push('q', '0.99 0.95 0.78 rg', '0.95 0.62 0.05 RG', '1 w', `42 ${y - 22} 528 22 re B`, 'Q');
    ops.push(
      'BT',
      '/F2 9 Tf',
      '0.57 0.25 0.05 rg',
      `50 ${y - 14} Td`,
      '(SYNTHETIC DEMONSTRATION DATA - TEST FIXTURE ONLY (NOT FOR LIVE HIRING)) Tj',
      'ET'
    );
    y -= 32;
  }

  // QR Box on top-right when verified
  if (qrImage) {
    const qrSize = 86;
    const qrX = 474;
    const qrY = y - qrSize - 6;
    ops.push('q', '0.82 0.85 0.89 RG', '0.8 w', `${qrX - 6} ${qrY - 18} ${qrSize + 12} ${qrSize + 24} re S`, 'Q');
    ops.push('q', `${qrSize} 0 0 ${qrSize} ${qrX} ${qrY} cm`, '/QR Do', 'Q');
    ops.push(
      'BT',
      '/F3 7.5 Tf',
      '0.11 0.31 0.85 rg',
      `${qrX - 2} ${qrY - 12} Td`,
      `(${escapePdfText(hydrated.verification_token || 'UNSEALED')}) Tj`,
      'ET'
    );
  }

  const drawTextLine = (text, { font = '/F1', size = 9.5, color = '0.12 0.16 0.22', x = 44, step = 14 } = {}) => {
    if (y < 62) return;
    ops.push('BT', `${font} ${size} Tf`, `${color} rg`, `${x} ${y} Td`, `(${escapePdfText(text)}) Tj`, 'ET');
    y -= step;
  };

  const drawSectionBar = (title, bg = '0.93 0.96 1', fg = '0.11 0.24 0.55') => {
    if (y < 84) return;
    y -= 4;
    ops.push('q', `${bg} rg`, `42 ${y - 14} 528 18 re f`, 'Q');
    ops.push('BT', '/F2 10 Tf', `${fg} rg`, `48 ${y - 9} Td`, `(${escapePdfText(title)}) Tj`, 'ET');
    y -= 24;
  };

  // Candidate Summary block
  drawTextLine(`Verification Status: ${formatStatusLabel(hydrated.status)}`, { font: '/F2', size: 11.5, step: 16 });
  drawTextLine(`Token: ${hydrated.verification_token || 'Not issued yet'}`, { font: '/F3', size: 9, color: '0.11 0.31 0.85' });
  drawTextLine(`Candidate: ${hydrated.profile?.full_name || '—'}   |   NID (Masked): ${hydrated.profile?.nid_masked || '—'}`);
  drawTextLine(`Location: ${hydrated.district}, ${hydrated.division}`);
  drawTextLine(`Education: ${hydrated.profile?.highest_education || '—'} (${hydrated.profile?.institution_name || '—'})`);
  drawTextLine(`Requested By: ${hydrated.organization_name || '—'} — ${hydrated.target_role || '—'}`);
  if (qrImage && y > 580) y = 576;

  // Section 1: AI Screening
  drawSectionBar('1. AI / Automated Consistency Screening (Advisory Only)');
  drawTextLine(
    `Advisory Risk Score: ${hydrated.risk_score ?? 0}/100 (${hydrated.risk_level || 'LOW'})   |   Checks Passed: ${hydrated.ocrSummary?.checksPassed ?? '—'}/${hydrated.ocrSummary?.totalChecks ?? 8}`,
    { font: '/F2', size: 9.5 }
  );
  drawTextLine(
    'Disclaimer: AI OCR & risk scoring are advisory screening signals only; verified status requires reliable source evidence.',
    { size: 8.5, color: '0.35 0.40 0.46', step: 13 }
  );
  for (const f of (hydrated.fraudFindings || []).slice(0, 4)) {
    for (const chunk of wrapLines(`- [${f.severity}] ${f.title}: ${f.description}`, 92).slice(0, 2)) {
      drawTextLine(chunk, { size: 8.5, color: '0.6 0.12 0.12', x: 48, step: 12 });
    }
  }

  // Section 2: Source Evidence & Manual Review
  drawSectionBar('2. Verified Source Evidence & Manual Review', '0.92 0.99 0.95', '0.02 0.37 0.27');
  const evList = hydrated.evidence || [];
  if (evList.length === 0) {
    drawTextLine('No source evidence records attached yet.', { size: 9, color: '0.4 0.45 0.5' });
  } else {
    for (const ev of evList.slice(0, 4)) {
      const line = `- [${ev.evidence_status}] ${ev.source_name || ev.source_code} | Ref: ${ev.reference_number}${ev.is_test_data ? ' (Synthetic Test)' : ''}`;
      for (const chunk of wrapLines(line, 92)) {
        drawTextLine(chunk, { size: 8.5, x: 48, step: 12 });
      }
    }
  }
  const reviews = hydrated.manualReviews || [];
  if (reviews.length > 0) {
    const r = reviews[0];
    drawTextLine(`Latest Manual Review (${r.reviewer_role.toUpperCase()} - ${r.reviewer_name}): ${r.decision}`, {
      font: '/F2',
      size: 8.8,
      step: 13,
    });
    for (const chunk of wrapLines(`Notes: ${r.notes}`, 92).slice(0, 2)) {
      drawTextLine(chunk, { size: 8.5, color: '0.25 0.3 0.35', x: 48, step: 12 });
    }
  } else if (hydrated.reviewer_notes) {
    drawTextLine(`Reviewer Notes: ${hydrated.reviewer_notes}`, { size: 8.5, color: '0.25 0.3 0.35', step: 12 });
  }

  // Section 3: Documents & Cryptographic Proof
  drawSectionBar('3. Checked Documents & SHA-256 Seal', '0.95 0.96 0.97', '0.12 0.16 0.22');
  drawTextLine(`Payload SHA-256: ${hydrated.payload_sha256 || 'Not sealed yet'}`, {
    font: '/F3',
    size: 8,
    color: '0.12 0.25 0.68',
    step: 12,
  });
  drawTextLine(`Integrity Check: ${hydrated.cryptoIntegrity?.tamperStatus || 'UNSEALED'}`, {
    font: '/F3',
    size: 8.5,
    step: 13,
  });
  for (const d of (hydrated.documents || []).slice(0, 5)) {
    drawTextLine(
      `- ${d.doc_type} (${d.original_filename}) | OCR: ${d.ocr_provider || 'n/a'} (${Math.round((d.ocr_confidence || 0) * 100)}%) | SHA: ${d.file_sha256.slice(0, 18)}...`,
      { size: 8.3, x: 48, step: 12 }
    );
  }

  // Footer
  ops.push(
    'BT',
    '/F1 8 Tf',
    '0.45 0.5 0.55 rg',
    '42 44 Td',
    `(JobVerify AI - Validate online at /verify/${escapePdfText(hydrated.verification_token || '')}) Tj`,
    'ET'
  );

  const streamContent = ops.join('\n');
  const xObjectEntry = qrImage ? ' /XObject << /QR 8 0 R >>' : '';

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R >>${xObjectEntry} >> >>\nendobj\n`,
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'latin1')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    '7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>\nendobj\n',
  ];

  const chunks = [Buffer.from('%PDF-1.4\n', 'latin1')];
  const offsets = [0];
  let byteLen = chunks[0].length;

  for (const objStr of objects) {
    offsets.push(byteLen);
    const buf = Buffer.from(objStr, 'latin1');
    chunks.push(buf);
    byteLen += buf.length;
  }

  if (qrImage) {
    offsets.push(byteLen);
    const head = Buffer.from(
      `8 0 obj\n<< /Type /XObject /Subtype /Image /Width ${qrImage.width} /Height ${qrImage.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${qrImage.deflatedRgb.length} >>\nstream\n`,
      'latin1'
    );
    const tail = Buffer.from('\nendstream\nendobj\n', 'latin1');
    chunks.push(head, qrImage.deflatedRgb, tail);
    byteLen += head.length + qrImage.deflatedRgb.length + tail.length;
  }

  const totalObjs = objects.length + (qrImage ? 1 : 0);
  let xref = `xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${byteLen}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, 'latin1'));

  return Buffer.concat(chunks);
}

/**
 * Generate a downloadable binary PDF verification report (uses PDFKit when available, else native PDF 1.4).
 */
async function generateVerificationPdfBuffer(hydrated) {
  let PDFDocument = null;
  try {
    PDFDocument = require('pdfkit');
  } catch {
    return buildNativePdfBuffer(hydrated);
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42 });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.text('JobVerify AI Report');
    doc.end();
  });
}

module.exports = {
  generateVerificationPdfBuffer,
  buildNativePdfBuffer,
};
