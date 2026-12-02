const path = require('path');

const formats = {
  '.pdf': { type: 'application/pdf', test: b => b.subarray(0, 5).toString() === '%PDF-' },
  '.doc': { type: 'application/msword', test: b => b.subarray(0, 8).equals(Buffer.from('d0cf11e0a1b11ae1', 'hex')) },
  '.docx': { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', test: b => b.subarray(0, 4).equals(Buffer.from('504b0304', 'hex')) },
  '.jpg': { type: 'image/jpeg', test: b => b.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) },
  '.jpeg': { type: 'image/jpeg', test: b => b.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) },
  '.png': { type: 'image/png', test: b => b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) },
  '.webp': { type: 'image/webp', test: b => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' },
  '.xls': { type: 'application/vnd.ms-excel', test: b => b.subarray(0, 8).equals(Buffer.from('d0cf11e0a1b11ae1', 'hex')) },
  '.xlsx': { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', test: b => b.subarray(0, 4).equals(Buffer.from('504b0304', 'hex')) },
  '.mp4': { type: 'video/mp4', test: b => b.subarray(4, 8).toString() === 'ftyp' },
  '.webm': { type: 'video/webm', test: b => b.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex')) },
};

function validateDocumentFile(file) {
  if (!file) return null;
  const filename = path.basename(file.originalname.replace(/\\/g, '/')).slice(0, 180);
  const format = formats[path.extname(filename).toLowerCase()];
  return format && format.test(file.buffer) ? { filename, contentType: format.type } : null;
}

function validateSyllabusFile(file) {
  return validateDocumentFile(file);
}

module.exports = { validateDocumentFile: (file) => {
  const info = validateDocumentFile(file);
  if (!info) return null;
  const ext = path.extname(info.filename).toLowerCase();
  return ['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? info : null;
}, validateSyllabusFile };
