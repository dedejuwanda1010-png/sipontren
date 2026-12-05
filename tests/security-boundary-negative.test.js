'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLocalRoleViewAdapter } = require('../local-role-adapter.js');

function redTeamFixture() {
  return {
    students: [
      { nis: 'NIS-A', name: 'Santri A', kelas: 'VII-A', pin: 'PRIVATE-A' },
      { nis: 'NIS-B', name: 'Santri B', kelas: 'VII-B', pin: 'PRIVATE-B' }
    ],
    permits: [
      { id: 'PER-A', nis: 'NIS-A', type: 'Izin', status: 'pending' },
      { id: 'PER-B', nis: 'NIS-B', type: 'Pulang', status: 'approved' }
    ],
    payments: [
      { id: 'PAY-A', nis: 'NIS-A', month: 'Juli', amount: 100, status: 'paid' },
      { id: 'PAY-B', nis: 'NIS-B', month: 'Juli', amount: 200, status: 'paid' }
    ],
    teachers: [
      { code: 'G-A', name: 'Guru A', kelas: ['VII-A'], mapel: 'IPA', pin: 'PRIVATE' },
      { code: 'G-B', name: 'Guru B', kelas: ['VII-B'], mapel: 'IPS', pin: 'PRIVATE' }
    ],
    attendanceLogs: [
      { id: 'ATT-A', nis: 'NIS-A', kelas: 'VII-A', mapel: 'IPA', date: '2026-12-01', status: 'Hadir', teacherCode: 'G-A' },
      { id: 'ATT-B', nis: 'NIS-B', kelas: 'VII-B', mapel: 'IPS', date: '2026-12-01', status: 'Hadir', teacherCode: 'G-B' },
      { id: 'ATT-LEGACY', nis: 'NIS-B', kelas: 'VII-B', mapel: 'IPS', date: '2026-12-02', status: 'Izin' }
    ],
    paymentsByCashier: [{ id: 'LEDGER-1', amount: 999 }]
  };
}

test('KNOWN SECURITY GAP: caller can forge a guardian NIS and obtain another student view', () => {
  const adapter = createLocalRoleViewAdapter(redTeamFixture());

  // The adapter accepts a plain string; it has no authenticated identity context.
  const forgedRequest = adapter.guardianView('NIS-B');

  assert.equal(forgedRequest.student.name, 'Santri B');
  assert.deepEqual(forgedRequest.payments.map(row => row.id), ['PAY-B']);
});

test('KNOWN SECURITY GAP: caller can forge teacher class assignments', () => {
  const adapter = createLocalRoleViewAdapter(redTeamFixture());

  // A browser caller can supply a class list that was never verified by a server.
  const forgedRequest = adapter.teacherView('G-A', ['VII-A', 'VII-B']);

  assert.deepEqual(forgedRequest.attendance.map(row => row.id), ['ATT-A', 'ATT-LEGACY']);
});

test('KNOWN LIMITATION: unauthenticated access is not modeled or rejected by this adapter', () => {
  const adapter = createLocalRoleViewAdapter(redTeamFixture());

  // The function has no auth/session parameter, so it cannot distinguish a
  // signed-in user from an anonymous caller.
  const result = adapter.guardianView('NIS-A');

  assert.equal(result.student.name, 'Santri A');
});

test('finance ledger is not exposed through the guardian/teacher adapter API', () => {
  const adapter = createLocalRoleViewAdapter(redTeamFixture());

  assert.equal(adapter.financeView, undefined);
  assert.equal(adapter.bendaharaView, undefined);
});
