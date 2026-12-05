'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const contract = require('../role-data-contract.js');

test('guardian student projection excludes PIN, guardian contacts, and photo payload', () => {
  const source = {
    nis: 'S-1', name: 'Santri Uji', jenjang: 'Kelas 7', kelas: 'VII-A',
    pondokKelas: 'Kelas 1 Pondok', kamar: 'A-1', category: 'mandiri',
    customMonthlyFee: 0, pin: '1234', waliWa: '62800000000',
    photoData: 'data:image/png;base64,PRIVATE', bankAccount: 'PRIVATE'
  };
  const projected = contract.projectGuardianStudent(source);
  assert.deepEqual(Object.keys(projected).sort(), [
    'category', 'customMonthlyFee', 'jenjang', 'kelas', 'kamar',
    'name', 'nis', 'pondokKelas'
  ].sort());
  assert.equal(projected.pin, undefined);
  assert.equal(projected.waliWa, undefined);
  assert.equal(projected.photoData, undefined);
  assert.equal(source.pin, '1234');
});

test('teacher profile projection excludes PIN and personal contact details', () => {
  const projected = contract.projectTeacherProfile({
    code: 'G-1', name: 'Guru Uji', mapel: 'Matematika', kelas: ['VII-A'],
    pin: '9999', phone: 'PRIVATE', address: 'PRIVATE'
  });
  assert.deepEqual(projected, {
    code: 'G-1', name: 'Guru Uji', mapel: 'Matematika', kelas: ['VII-A']
  });
});

test('guardian permit and payment lists retain only explicitly approved fields', () => {
  const permits = contract.projectGuardianPermits([
    { id: 'I-1', type: 'Pulang', letterNo: '01', outDate: '2026-01-01',
      returnDate: '2026-01-02', status: 'pending', returnedAt: '',
      internalNote: 'PRIVATE', reviewedBy: 'PRIVATE' },
    null,
    'invalid'
  ]);
  assert.equal(permits.length, 1);
  assert.equal(permits[0].internalNote, undefined);

  const payments = contract.projectGuardianPayments([
    { id: 'P-1', month: 'Juli', varKey: 'spp', amount: 100,
      date: '2026-07-01', status: 'paid', cashierNote: 'PRIVATE',
      bankAccount: 'PRIVATE' }
  ]);
  assert.deepEqual(payments[0], {
    id: 'P-1', month: 'Juli', varKey: 'spp', amount: 100,
    date: '2026-07-01', status: 'paid'
  });
});

test('published announcement and public PPDB status projections are allowlisted', () => {
  assert.deepEqual(contract.projectPublishedAnnouncements([
    { id: 'A-1', title: 'Info', content: 'Isi', date: '2026-01-01',
      audience: 'wali', draft: false, privateAttachment: 'PRIVATE' }
  ])[0], {
    id: 'A-1', title: 'Info', content: 'Isi', date: '2026-01-01', audience: 'wali'
  });

  assert.deepEqual(contract.projectPublicPpdbStatus({
    id: 'PPDB-1', status: 'Menunggu Verifikasi', submittedAt: '2026-01-01',
    applicantName: 'PRIVATE', guardianPhone: 'PRIVATE', docs: { ktp: 'PRIVATE' }
  }), {
    id: 'PPDB-1', status: 'Menunggu Verifikasi', submittedAt: '2026-01-01'
  });
});

test('invalid records are rejected without mutating source data', () => {
  const source = { id: 'P-1', status: 'pending', amount: 100, extra: 'secret' };
  const before = structuredClone(source);
  assert.equal(contract.projectGuardianStudent(null), null);
  assert.deepEqual(contract.projectGuardianPermits({ not: 'an array' }), []);
  contract.projectGuardianPayments([source]);
  assert.deepEqual(source, before);
});
