const zlib = require('node:zlib');

// CRC32 lookup table for valid PNG chunk checksums
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Generates a valid, visually styled PNG badge/card image with embedded tEXt OCR/metadata chunks.
 */
function generateSamplePng({
  accentRgb = [6, 95, 70],
  bgRgb = [244, 251, 248],
  width = 360,
  height = 200,
  metadata = {},
  ocrText = '',
}) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // Draw clean bordered document card graphic (header bar + watermark lines)
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < width; x += 1) {
      const idx = rowStart + 1 + x * 3;
      const isBorder = x < 4 || x >= width - 4 || y < 4 || y >= height - 4;
      const isHeader = y >= 4 && y < 44;
      const isStripe =
        (y >= 68 && y <= 76 && x >= 24 && x <= 260) ||
        (y >= 96 && y <= 104 && x >= 24 && x <= 220) ||
        (y >= 124 && y <= 132 && x >= 24 && x <= 290) ||
        (y >= 152 && y <= 160 && x >= 24 && x <= 180);
      const isSeal = (x - 305) ** 2 + (y - 132) ** 2 <= 28 ** 2;

      let rgb = bgRgb;
      if (isBorder || isHeader) {
        rgb = accentRgb;
      } else if (isSeal) {
        rgb = [209, 250, 229];
      } else if (isStripe) {
        rgb = [148, 163, 184];
      }

      raw[idx] = rgb[0];
      raw[idx + 1] = rgb[1];
      raw[idx + 2] = rgb[2];
    }
  }

  const idatData = zlib.deflateSync(raw);
  const chunks = [makePngChunk('IHDR', ihdr)];

  for (const [k, v] of Object.entries(metadata)) {
    chunks.push(makePngChunk('tEXt', Buffer.from(`${k}\0${v}`, 'utf8')));
  }
  if (ocrText) {
    chunks.push(makePngChunk('tEXt', Buffer.from(`OCRText\0${ocrText}`, 'utf8')));
  }

  chunks.push(makePngChunk('IDAT', idatData));
  chunks.push(makePngChunk('IEND', Buffer.alloc(0)));

  return Buffer.concat([signature, ...chunks]);
}

function escapePdfText(str) {
  return String(str).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * Generates a valid PDF 1.4 document with clean layout, standard WinAnsi fonts, and Info metadata.
 */
function generateSamplePdf({
  title = 'Job Verify AI Document',
  lines = [],
  producer = 'Bangladesh Official Document Portal PDF/A',
  creator = 'Official Registry System',
  creationDate = "D:20250115103000+06'00'",
  modDate = "D:20250115103000+06'00'",
}) {
  const streamLines = [
    // Subtle outer border and header bar for clean visual rendering
    'q',
    '0.85 0.88 0.92 RG',
    '1 w',
    '36 36 540 720 re S',
    '0.15 0.39 0.92 rg',
    '36 710 540 46 re f',
    'Q',
    'BT',
    '/F2 14 Tf',
    '1 1 1 rg',
    '52 728 Td',
    `(${escapePdfText(title)}) Tj`,
    '0.12 0.16 0.22 rg',
    '/F1 11 Tf',
    '0 -46 Td',
  ];

  for (const line of lines) {
    streamLines.push(`(${escapePdfText(line)}) Tj`);
    streamLines.push('0 -22 Td');
  }
  streamLines.push('ET');
  const streamContent = streamLines.join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'latin1')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    `7 0 obj\n<< /Title (${escapePdfText(title)}) /Producer (${escapePdfText(producer)}) /Creator (${escapePdfText(creator)}) /CreationDate (${escapePdfText(creationDate)}) /ModDate (${escapePdfText(modDate)}) >>\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}

module.exports = {
  generateSamplePng,
  generateSamplePdf,
};
