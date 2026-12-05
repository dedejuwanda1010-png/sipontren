'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLocalRoleViewAdapter } = require('../local-role-adapter.js');

function fixture() {
  return {
    students: [
      { nis: 'NIS-01', name: 'Santri Satu', kelas: 'VII-A', pin: 'SECRET-1', waliWa: 'PRIVATE' },
      { nis: 'NIS-02', name: 'Santri Dua', kelas: 'VII-B', pin: 'SECRET-2', waliWa: 'PRIVATE' }
    ],
    permits: [
      { id: 'PER-1', nis: 'NIS-01', type: 'Izin', status: 'pending', internalNote: 'PRIVATE' },
      { id: 'PER-2', nis: 'NIS-02', type: 'Pulang', status: 'approved' }
    ],
    payments: [
      { id: 'PAY-1', nis: 'NIS-01', month: 'Juli', amount: 100, status: 'paid', cashierNote: 'PRIVATE' },
      { id: 'PAY-2', nis: 'NIS-02', month: 'Agustus', amount: 200, status: 'paid' }
    ],
    teachers: [
      { code: 'G-01', name: 'Guru Satu', kelas: ['VII-A'], mapel: 'IPA', pin: 'SECRET' },
      { code: 'G-02', name: 'Guru Dua', kelas: ['VII-B'], mapel: 'IPS', pin: 'SECRET' }
    ],
    attendanceLogs: [
      { id: 'ATT-1', nis: 'NIS-01', kelas: 'VII-A', mapel: 'IPA', date: '2026-12-01', status: 'Hadir', teacherCode: 'G-01' },
      { id: 'ATT-2', nis: 'NIS-02', kelas: 'VII-B', mapel: 'IPS', date: '2026-12-01', status: 'Hadir', teacherCode: 'G-02' },
      { id: 'ATT-3', nis: 'NIS-01', kelas: 'VII-A', mapel: 'IPA', date: '2026-12-02', status: 'Izin', teacherCode: 'G-02' }
    ]
  };
}

test('guardian fixture view contains only the explicitly linked NIS', () => {
  const adapter = createLocalRoleViewAdapter(fixture());
  const view = adapter.guardianView('NIS-01');
  assert.equal(view.student.name, 'Santri Satu');
  assert.deepEqual(view.permits.map(row => row.id), ['PER-1']);
  assert.deepEqual(view.payments.map(row => row.id), ['PAY-1']);
  assert.equal(view.student.pin, undefined);
  assert.equal(view.student.waliWa, undefined);
  assert.equal(view.permits[0].internalNote, undefined);
  assert.equal(view.payments[0].cashierNote, undefined);
});

test('guardian fixture view fails closed for missing or unknown NIS', () => {
  const adapter = createLocalRoleViewAdapter(fixture());
  assert.deepEqual(adapter.guardianView('NIS-UNKNOWN'), {
    student: null, permits: [], payments: []
  });
  assert.deepEqual(adapter.guardianView(''), {
    student: null, permits: [], payments: []
  });
});

test('teacher fixture view includes only supplied classes and matching teacher rows', () => {
  const adapter = createLocalRoleViewAdapter(fixture());
  const view = adapter.teacherView('G-01', ['VII-A']);
  assert.equal(view.teacher.name, 'Guru Satu');
  assert.equal(view.teacher.pin, undefined);
  assert.deepEqual(view.attendance.map(row => row.id), ['ATT-1']);
});

test('teacher fixture view rejects invalid assignments and unknown teacher', () => {
  const adapter = createLocalRoleViewAdapter(fixture());
  assert.deepEqual(adapter.teacherView('G-01', 'VII-A'), {
    teacher: null, attendance: []
  });
  assert.deepEqual(adapter.teacherView('UNKNOWN', ['VII-A']), {
    teacher: null, attendance: []
  });
});

test('adapter does not mutate fixture source data', () => {
  const source = fixture();
  const before = structuredClone(source);
  const adapter = createLocalRoleViewAdapter(source);
  adapter.guardianView('NIS-01');
  adapter.teacherView('G-01', ['VII-A']);
  assert.deepEqual(source, before);
});
