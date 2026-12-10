// Minimal valid 1x1 blue PNG (verified CRC32)
const PNG_1X1_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAADklEQVR4nGNgGAWjgAoAAA8AAQKjQ6kAAAAASUVORK5CYII=';

// Minimal valid 1x1 JPEG (standard JFIF)
const JPG_1X1_B64 = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

function base64ToUint8(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function buildTwoPagePdfBytes() {
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    '4 0 obj\n<< /Length 96 >>\nstream\nBT\n/F1 18 Tf\n72 700 Td\n(CSV W0.5 Test Receipt - PAGE 1 of 2) Tj\n0 -30 Td\n(Scroll down to verify Page 2 on iOS Safari) Tj\nET\nendstream\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 7 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    '7 0 obj\n<< /Length 92 >>\nstream\nBT\n/F1 18 Tf\n72 700 Td\n(CSV W0.5 Test Receipt - PAGE 2 of 2) Tj\n0 -30 Td\n(Multi-page PDF check passed) Tj\nET\nendstream\nendobj\n'
  ];

  // Fix exact stream lengths dynamically
  function fixStreamLen(objStr) {
    const sIdx = objStr.indexOf('stream\n');
    const eIdx = objStr.indexOf('\nendstream');
    if (sIdx === -1 || eIdx === -1) return objStr;
    const len = eIdx - (sIdx + 7);
    return objStr.replace(/\/Length \d+/, `/Length ${len}`);
  }

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const rawObj of objects) {
    const obj = fixStreamLen(rawObj);
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

export function getFixture(kind) {
  if (kind === 'jpg') {
    return { mime_type: 'image/jpeg', bytes: base64ToUint8(JPG_1X1_B64), filename: 'w0-fixture.jpg' };
  }
  if (kind === 'png') {
    return { mime_type: 'image/png', bytes: base64ToUint8(PNG_1X1_B64), filename: 'w0-fixture.png' };
  }
  if (kind === 'pdf') {
    return { mime_type: 'application/pdf', bytes: buildTwoPagePdfBytes(), filename: 'w0-fixture-2page.pdf' };
  }
  if (kind === 'html') {
    return {
      mime_type: 'text/html',
      bytes: new TextEncoder().encode('<html><body>disallowed</body></html>'),
      filename: 'w0-disallowed.html'
    };
  }
  return null;
}
