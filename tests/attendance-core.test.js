'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../functions/attendance-core');

const valid = {
  nis: '2026001', kelas: 'Kelas 7', mapel: 'Bahasa Inggris', topic: 'Unit 1',
  mode: 'mapel', status: 'Tepat Waktu', isoDate: '2026-12-06', time: '07:10',
  requestId: 'request_20261206_001'
};

test('attendance input accepts a valid bounded record', () => {
  const result = core.validateAttendanceInput(valid);
  assert.equal(result.ok, true);
  assert.equal(result.value.nis, '2026001');
});

test('attendance input rejects malformed NIS, status, mode, date, and idempotency key', () => {
  for (const patch of [
    { nis: '../2026001' }, { status: 'Hadir' }, { mode: 'admin' },
    { isoDate: '2026-02-30' }, { requestId: 'short' }, { time: '25:99' }
  ]) assert.equal(core.validateAttendanceInput({ ...valid, ...patch }).ok, false);
});

test('teacher must be active and assigned to class, subject, and role', () => {
  const teacher = { active: true, roleType: 'sekolah', classes: ['Kelas 7'], subjects: ['Bahasa Inggris'] };
  const student = { kelas: 'Kelas 7' };
  assert.equal(core.teacherCanRecord(teacher, valid, student), true);
  assert.equal(core.teacherCanRecord({ ...teacher, active: false }, valid, student), false);
  assert.equal(core.teacherCanRecord({ ...teacher, classes: ['Kelas 8'] }, valid, student), false);
  assert.equal(core.teacherCanRecord({ ...teacher, subjects: ['Matematika'] }, valid, student), false);
  assert.equal(core.teacherCanRecord({ ...teacher, roleType: 'pondok' }, valid, student), false);
});

test('pondok attendance checks pondok class and role', () => {
  const attendance = { ...valid, mode: 'pondok', mapel: '' , kelas: 'Kelas 2 Pondok' };
  assert.equal(core.teacherCanRecord(
    { active: true, roleType: 'pondok', classes: ['Kelas 2 Pondok'], subjects: [] },
    attendance,
    { pondokKelas: 'Kelas 2 Pondok' }
  ), true);
});

test('idempotency accepts an identical retry but rejects changed attendance details or teacher', () => {
  const record = { ...valid, teacherUid: 'teacher-a' };
  assert.equal(core.sameRequest(record, { ...valid, teacherUid: 'teacher-a' }), true);
  assert.equal(core.sameRequest(record, { ...valid, teacherUid: 'teacher-b' }), false);
  assert.equal(core.sameRequest(record, { ...valid, teacherUid: 'teacher-a', status: 'Izin' }), false);
  assert.equal(core.sameRequest(record, { ...valid, teacherUid: 'teacher-a', time: '07:11' }), false);
  assert.equal(core.sameRequest(record, { ...valid, teacherUid: 'teacher-a', topic: 'Unit 2' }), false);
});
