function escapePdf(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/([\\()])/g, '\\$1');
}

function text(value, x, y, size = 12, bold = false) {
  return `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td (${escapePdf(value)}) Tj ET`;
}

function generateCertificate({ studentName, courseTitle, certificateNumber, completedAt }) {
  const issued = completedAt ? new Date(completedAt).toLocaleDateString('en-GB', {
    day: '2-digit', month: 'long', year: 'numeric',
  }) : '';
  const commands = [
    '0.08 0.22 0.38 rg 0 0 612 792 re f',
    '1 1 1 rg 28 28 556 736 re f',
    '0.08 0.42 0.67 RG 3 w 42 42 528 708 re S',
    text('LISH LEARNING HUB', 205, 680, 16, true),
    text('CERTIFICATE OF COMPLETION', 136, 610, 24, true),
    text('This is to certify that', 238, 550, 12),
    text(studentName, 170, 505, 22, true),
    text('has successfully completed', 220, 465, 12),
    text(courseTitle, 125, 420, 18, true),
    text(`Completion date: ${issued}`, 205, 375, 11),
    text(`Certificate number: ${certificateNumber}`, 175, 350, 11),
    '0.35 0.43 0.52 RG 1 w 180 235 m 432 235 l S',
    text('Director signature and stamp', 225, 212, 10),
    text('Lish Learning Hub', 238, 190, 10, true),
    text('Download prepared for signature by the Lish Director.', 175, 95, 9),
  ].join('\n');
  const streamLength = Buffer.byteLength(commands);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    `<< /Length ${streamLength} >>\nstream\n${commands}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach(offset => { pdf += `${String(offset).padStart(10, '0')} 00000 n \n`; });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf);
}

module.exports = { generateCertificate };
