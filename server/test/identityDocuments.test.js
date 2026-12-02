const test = require('node:test');
const assert = require('node:assert/strict');
const identity = require('../services/identityDocuments');
const { validateDocumentFile, validateSyllabusFile } = require('../validation/documentFile');
const { normalizeHome } = require('../controllers/homeContentController');

test('identity files are encrypted and bound to the document and enrollment', t => {
  const oldKey = process.env.IDENTITY_DOCUMENT_KEY;
  process.env.IDENTITY_DOCUMENT_KEY = 'ab'.repeat(32);
  t.after(() => {
    if (oldKey === undefined) delete process.env.IDENTITY_DOCUMENT_KEY;
    else process.env.IDENTITY_DOCUMENT_KEY = oldKey;
  });
  const plaintext = Buffer.from('%PDF-private-test');
  const encrypted = identity.encrypt(plaintext, 'enrollment-one', 'document-one');
  assert.equal(encrypted.encrypted.includes(plaintext), false);
  const document = { id: 'document-one', encrypted_data: encrypted.encrypted, nonce: encrypted.nonce, auth_tag: encrypted.tag };
  assert.deepEqual(identity.decrypt(document, 'enrollment-one'), plaintext);
  assert.throws(() => identity.decrypt(document, 'enrollment-two'));
  assert.throws(() => identity.decrypt({ ...document, id: 'document-two' }, 'enrollment-one'));
  delete process.env.IDENTITY_DOCUMENT_KEY;
  assert.throws(() => identity.encrypt(plaintext, 'enrollment-one', 'document-one'), /not configured/);
});

test('document validation rejects unsupported and mislabeled files', () => {
  assert.equal(validateDocumentFile({ originalname: 'notes.pdf', buffer: Buffer.from('not a pdf') }), null);
  assert.equal(validateDocumentFile({ originalname: 'image.svg', buffer: Buffer.from('<svg>') }), null);
  assert.deepEqual(validateDocumentFile({ originalname: 'syllabus.pdf', buffer: Buffer.from('%PDF-test') }),
    { filename: 'syllabus.pdf', contentType: 'application/pdf' });
  assert.equal(validateDocumentFile({ originalname: 'fees.xlsx', buffer: Buffer.from('504b0304', 'hex') }), null);
  assert.deepEqual(validateSyllabusFile({ originalname: 'fees.xlsx', buffer: Buffer.from('504b0304', 'hex') }),
    { filename: 'fees.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  assert.deepEqual(validateSyllabusFile({ originalname: 'overview.mp4', buffer: Buffer.from('0000000066747970', 'hex') }),
    { filename: 'overview.mp4', contentType: 'video/mp4' });
});

test('homepage images retain valid locally uploaded file paths', () => {
  const content = normalizeHome({
    why: {
      features: [
        { imageUrl: '/uploads/course-1796114939755-393952378.jpg' },
        { imageUrl: '/uploads/course-1796114939752-362556135.png' },
        { imageUrl: '/uploads/course-1796114939751-916110144.webp' },
      ],
    },
    cta: { imageUrl: '/uploads/course-1796114939750-123456789.jpeg' },
  });
  assert.equal(content.why.features[0].imageUrl, '/uploads/course-1796114939755-393952378.jpg');
  assert.equal(content.why.features[1].imageUrl, '/uploads/course-1796114939752-362556135.png');
  assert.equal(content.why.features[2].imageUrl, '/uploads/course-1796114939751-916110144.webp');
  assert.equal(content.cta.imageUrl, '/uploads/course-1796114939750-123456789.jpeg');
});
