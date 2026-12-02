const test = require('node:test');
const assert = require('node:assert/strict');
const { validateCourse } = require('../validation/course');

test('dated timetable sessions require valid dates and increasing times while preserving legacy day schedules', () => {
  const valid = { schedule: [{ date: '2026-03-15', start: '09:00', end: '10:00', topic: 'Introduction' }] };
  assert.equal(validateCourse(valid, true).length, 0);
  assert.equal(validateCourse({ schedule: [{ day: 'Monday', start: '09:00', end: '10:00' }] }, true).length, 0);
  assert.ok(validateCourse({ schedule: [{ date: '2026-02-31', start: '10:00', end: '09:00' }] }, true).length);
});

test('validateCourse accepts a complete public course', () => {
  assert.deepEqual(validateCourse({
    title: 'Digital Skills',
    category: 'Technology',
    level: 'Beginner',
    duration: '8 weeks',
    price: '1200',
    description: 'Practical digital skills for work.',
    content: 'Lesson one',
    status: 'published',
  }), []);
});

test('validateCourse rejects invalid title, price, status, and oversized text', () => {
  const errors = validateCourse({
    title: 'x',
    price: '-1',
    status: 'public',
    description: 'a'.repeat(1501),
  });
  assert.equal(errors.length, 4);
});

test('validateCourse permits partial updates without requiring a title', () => {
  assert.deepEqual(validateCourse({ status: 'draft' }, true), []);
});
