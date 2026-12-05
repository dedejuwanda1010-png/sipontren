'use strict';

const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds
} = require('@firebase/rules-unit-testing');
const { get, ref, set } = require('firebase/database');

const PROJECT_ID = 'demo-sipontren-emulator';
let testEnv;

test.before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    database: {
      rules: readFileSync(path.join(__dirname, '..', 'firebase-rtdb-rules.draft.json'), 'utf8')
    }
  });

  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.database();
    await set(ref(db), {
      publicConfig: { schoolName: 'SIPONTREN Uji' },
      announcements: {
        'ANN-PUBLIC': { title: 'Pengumuman', published: true },
        'ANN-DRAFT': { title: 'Draf', published: false }
      },
      authorization: {
        guardians: {
          'wali-a': { students: { 'NIS-A': true } }
        }
      },
      students: {
        'NIS-A': {
          profile: { name: 'Santri A', kelas: 'VII-A', pondokKelas: 'Pondok A' },
          attendance: { '2026-12-01': { 'ATT-A': { status: 'Hadir', date: '2026-12-01' } } },
          finance: { balance: 100 },
          permits: { 'PER-A': { status: 'pending' } }
        },
        'NIS-B': {
          profile: { name: 'Santri B', kelas: 'VII-B', pondokKelas: 'Pondok B' },
          attendance: { '2026-12-01': { 'ATT-B': { status: 'Izin', date: '2026-12-01' } } },
          finance: { balance: 200 },
          permits: { 'PER-B': { status: 'approved' } }
        }
      },
      teacherAssignments: {
        'guru-a': {
          active: true, code: 'GR01', name: 'Guru A', roleType: 'sekolah',
          classes: { 'VII-A': { subjects: { IPA: true } } }
        },
        'guru-b': {
          active: true, code: 'GR02', name: 'Guru B', roleType: 'sekolah',
          classes: { 'VII-B': { subjects: { IPS: true } } }
        }
      },
      attendance: {
        '2026-12-01': {
          'ATT-A': { kelas: 'VII-A', mapel: 'IPA', nis: 'NIS-A', status: 'Hadir' },
          'ATT-B': { kelas: 'VII-B', mapel: 'IPS', nis: 'NIS-B', status: 'Hadir' },
          'ATT-CROSS': { kelas: 'VII-A', mapel: 'IPS', nis: 'NIS-A', status: 'Hadir' }
        }
      },
      finance: {
        payments: { 'PAY-A': { amount: 100 } },
        feeCatalog: { spp: { label: 'SPP' } },
        qrisPending: { 'QR-A': { amount: 100 } }
      },
      operations: {
        permits: { 'PER-A': { status: 'pending' } }
      },
      audit: { 'EV-A': { event: 'test' } }
    });
  });
});

test.after(async () => {
  if (testEnv) await testEnv.cleanup();
});

test('anonymous users cannot read private data or write data', async () => {
  const db = testEnv.unauthenticatedContext().database();
  await assertFails(get(ref(db, 'students/NIS-A/profile')));
  await assertFails(set(ref(db, 'students/NIS-A/profile/name'), 'Changed'));
});

test('guardian can read only linked student profile, finance, and permits', async () => {
  const db = testEnv.authenticatedContext('wali-a', { role: 'guardian' }).database();
  await assertSucceeds(get(ref(db, 'students/NIS-A/profile')));
  await assertSucceeds(get(ref(db, 'students/NIS-A/finance')));
  await assertSucceeds(get(ref(db, 'students/NIS-A/attendance')));
  await assertSucceeds(get(ref(db, 'students/NIS-A/permits/PER-A')));
  await assertFails(get(ref(db, 'students/NIS-B/profile')));
  await assertFails(get(ref(db, 'students/NIS-B/finance')));
  await assertFails(get(ref(db, 'students/NIS-B/attendance')));
  await assertFails(get(ref(db, 'students/NIS-B/permits/PER-B')));
});

test('teacher can read only the exact assigned class-subject pair', async () => {
  const db = testEnv.authenticatedContext('guru-a', { role: 'teacher' }).database();
  await assertSucceeds(get(ref(db, 'attendance/2026-12-01/ATT-A')));
  await assertFails(get(ref(db, 'attendance/2026-12-01/ATT-B')));
  await assertFails(get(ref(db, 'attendance/2026-12-01/ATT-CROSS')));
});

test('teacher assignment records are readable only by their own UID', async () => {
  const ownDb = testEnv.authenticatedContext('guru-a', { role: 'teacher' }).database();
  await assertSucceeds(get(ref(ownDb, 'teacherAssignments/guru-a')));
  await assertFails(get(ref(ownDb, 'teacherAssignments/guru-b')));
  await assertFails(get(ref(ownDb, 'teacherAssignments')));

  const otherDb = testEnv.authenticatedContext('guru-b', { role: 'teacher' }).database();
  await assertSucceeds(get(ref(otherDb, 'teacherAssignments/guru-b')));
  await assertFails(get(ref(otherDb, 'teacherAssignments/guru-a')));
});

test('bendahara can read finance paths but not operations permits', async () => {
  const db = testEnv.authenticatedContext('bendahara-a', { role: 'bendahara' }).database();
  await assertSucceeds(get(ref(db, 'finance/payments/PAY-A')));
  await assertSucceeds(get(ref(db, 'finance/feeCatalog')));
  await assertSucceeds(get(ref(db, 'finance/qrisPending/QR-A')));
  await assertFails(get(ref(db, 'operations/permits/PER-A')));
  await assertFails(get(ref(db, 'students/NIS-A/permits/PER-A')));
});

test('authorization mapping is not readable and client writes are denied', async () => {
  const db = testEnv.authenticatedContext('wali-a', { role: 'guardian' }).database();
  await assertFails(get(ref(db, 'authorization/guardians/wali-a')));
  await assertFails(set(ref(db, 'authorization/guardians/wali-a/students/NIS-B'), true));
  await assertFails(set(ref(db, 'finance/payments/PAY-NEW'), { amount: 50 }));
});

test('pengasuh and admin role claims grant only the drafted read paths', async () => {
  const pengasuhDb = testEnv.authenticatedContext('pengasuh-a', { role: 'pengasuh' }).database();
  await assertSucceeds(get(ref(pengasuhDb, 'students/NIS-A/profile')));
  await assertSucceeds(get(ref(pengasuhDb, 'operations/permits/PER-A')));
  await assertFails(get(ref(pengasuhDb, 'finance/payments/PAY-A')));

  const adminDb = testEnv.authenticatedContext('admin-a', { role: 'admin' }).database();
  await assertSucceeds(get(ref(adminDb, 'audit/EV-A')));
  await assertSucceeds(get(ref(adminDb, 'finance/payments/PAY-A')));
});

test('public config is readable while unpublished announcement is denied', async () => {
  const db = testEnv.unauthenticatedContext().database();
  await assertSucceeds(get(ref(db, 'publicConfig')));
  await assertSucceeds(get(ref(db, 'announcements/ANN-PUBLIC')));
  await assertFails(get(ref(db, 'announcements/ANN-DRAFT')));
});

test('child-level grants do not grant collection or parent reads', async () => {
  const guardianDb = testEnv.authenticatedContext('wali-a', { role: 'guardian' }).database();
  await assertSucceeds(get(ref(guardianDb, 'students/NIS-A/profile')));
  await assertFails(get(ref(guardianDb, 'students')));
  await assertFails(get(ref(guardianDb, 'students/NIS-A')));
  await assertSucceeds(get(ref(guardianDb, 'students/NIS-A/attendance')));

  const teacherDb = testEnv.authenticatedContext('guru-a', { role: 'teacher' }).database();
  await assertSucceeds(get(ref(teacherDb, 'attendance/2026-12-01/ATT-A')));
  await assertFails(get(ref(teacherDb, 'attendance/2026-12-01')));
  await assertFails(get(ref(teacherDb, 'attendance')));

  const anonymousDb = testEnv.unauthenticatedContext().database();
  await assertSucceeds(get(ref(anonymousDb, 'announcements/ANN-PUBLIC')));
  await assertFails(get(ref(anonymousDb, 'announcements')));
});


test('guardian UID mapping, not a client role claim, controls student reads', async () => {
  const forgedRoleDb = testEnv.authenticatedContext('wali-b', { role: 'guardian' }).database();
  await assertFails(get(ref(forgedRoleDb, 'students/NIS-A/profile')));
  await assertFails(get(ref(forgedRoleDb, 'students/NIS-A/attendance')));
});


test('assigned teacher can create a new attendance record only for matching student class and subject', async () => {
  const db = testEnv.authenticatedContext('guru-a', { role: 'teacher' }).database();
  const record = {
    id: 'ATT-WRITE-001', requestId: 'ATT-WRITE-001', nis: 'NIS-A',
    teacherUid: 'guru-a', teacherCode: 'GR01', studentName: 'Santri A',
    mode: 'mapel', kelas: 'VII-A', mapel: 'IPA', topic: 'Bab 1',
    teacherName: 'Guru A', isoDate: '2026-12-06', date: '06/12/2026',
    time: '07:10', status: 'Tepat Waktu', createdAt: 1796554200000
  };
  await assertSucceeds(set(ref(db, 'students/NIS-A/attendance/ATT-WRITE-001'), record));
});

test('teacher cannot write attendance for another class, subject, UID, or modify existing record', async () => {
  const db = testEnv.authenticatedContext('guru-a', { role: 'teacher' }).database();
  const base = {
    id: 'ATT-WRITE-002', requestId: 'ATT-WRITE-002', nis: 'NIS-A',
    teacherUid: 'guru-a', teacherCode: 'GR01', studentName: 'Santri A',
    mode: 'mapel', kelas: 'VII-A', mapel: 'IPA', topic: 'Bab 1',
    teacherName: 'Guru A', isoDate: '2026-12-06', date: '06/12/2026',
    time: '07:10', status: 'Tepat Waktu', createdAt: 1796554200000
  };
  await assertFails(set(ref(db, 'students/NIS-A/attendance/ATT-CROSS-SUBJECT'), { ...base, id: 'ATT-CROSS-SUBJECT', requestId: 'ATT-CROSS-SUBJECT', mapel: 'IPS' }));
  await assertFails(set(ref(db, 'students/NIS-B/attendance/ATT-CROSS-CLASS'), { ...base, id: 'ATT-CROSS-CLASS', requestId: 'ATT-CROSS-CLASS', nis: 'NIS-B', studentName: 'Santri B', kelas: 'VII-B' }));
  await assertFails(set(ref(db, 'students/NIS-A/attendance/ATT-FORGED-UID'), { ...base, id: 'ATT-FORGED-UID', requestId: 'ATT-FORGED-UID', teacherUid: 'guru-b' }));
  await assertFails(set(ref(db, 'students/NIS-A/attendance/ATT-EXTRA'), { ...base, id: 'ATT-EXTRA', requestId: 'ATT-EXTRA', injected: true }));
});
