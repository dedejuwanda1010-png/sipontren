'use strict';

// Staging-only teacher provisioning. Dry-run is the default; --apply writes Auth and assignments.
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getDatabase } = require('firebase-admin/database');
const PROJECT_ID = 'sipontren-staging';
const DATABASE_URL = 'https://sipontren-staging-default-rtdb.asia-southeast1.firebasedatabase.app';

function loginEmail(code) {
  const encoded = Buffer.from(code, 'utf8').toString('base64url');
  return 'guru-' + encoded + '@sipontren-staging.firebaseapp.com';
}

function validateTeachers(rows) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('Input teachers harus berupa array yang tidak kosong.');
  const seen = new Set();
  return rows.map((row, index) => {
    const code = typeof row.code === 'string' ? row.code.trim().toUpperCase() : '';
    const pin = row.pin;
    const roleType = row.roleType;
    const classes = Array.isArray(row.classes) ? [...new Set(row.classes.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim()))] : [];
    const subjects = Array.isArray(row.subjects) ? [...new Set(row.subjects.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim()))] : [];
    if (!/^[A-Z0-9-]{2,20}$/.test(code)) throw new Error('Kode guru tidak valid pada baris ' + (index + 1));
    if (typeof pin !== 'string' || !/^\d{6,12}$/.test(pin)) throw new Error('PIN guru harus 6–12 angka untuk ' + code);
    if (!['sekolah', 'pondok'].includes(roleType) || classes.length === 0) throw new Error('roleType/kelas tidak valid untuk ' + code);
    if (roleType === 'sekolah' && subjects.length === 0) throw new Error('Mapel wajib diisi untuk guru sekolah ' + code);
    if (seen.has(code)) throw new Error('Kode guru duplikat: ' + code);
    seen.add(code);
    return { code, pin, roleType, classes, subjects, name: typeof row.name === 'string' ? row.name.trim().slice(0, 120) : '', active: row.active !== false };
  });
}

async function main() {
  const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const inputPath = process.argv.slice(2).find(arg => !arg.startsWith('--'));
  const apply = process.argv.includes('--apply');
  if (!keyPath || !inputPath) throw new Error('Gunakan GOOGLE_APPLICATION_CREDENTIALS=/lokasi/key.json node functions/provision-staging-teachers.js input.json [--apply]');
  const key = JSON.parse(fs.readFileSync(path.resolve(keyPath), 'utf8'));
  if (key.project_id !== PROJECT_ID) throw new Error('DITOLAK: service account bukan milik project staging ' + PROJECT_ID);
  const input = JSON.parse(fs.readFileSync(path.resolve(inputPath), 'utf8'));
  const teachers = validateTeachers(input.teachers);
  console.log((apply ? 'APPLY' : 'DRY-RUN') + ' — project: ' + PROJECT_ID);
  for (const row of teachers) console.log(row.code + ' -> ' + loginEmail(row.code) + ' | ' + row.roleType + ' | ' + row.classes.join(', '));
  if (!apply) { console.log('Belum ada perubahan. Periksa kode, kelas, mapel, dan PIN sebelum memakai --apply.'); return; }
  const app = initializeApp({ credential: cert(key), databaseURL: DATABASE_URL });
  const auth = getAuth(app);
  const db = getDatabase(app);
  try {
    for (const row of teachers) {
      const email = loginEmail(row.code);
      let user;
      try {
        user = await auth.getUserByEmail(email);
        user = await auth.updateUser(user.uid, { password: row.pin, disabled: !row.active });
      } catch (error) {
        if (error.code !== 'auth/user-not-found') throw error;
        user = await auth.createUser({ email, password: row.pin, disabled: !row.active });
      }
      await auth.setCustomUserClaims(user.uid, { role: 'teacher' });
      const classes = {};
      for (const kelas of row.classes) classes[kelas] = { subjects: Object.fromEntries(row.subjects.map(subject => [subject, true])) };
      await db.ref('teacherAssignments/' + user.uid).set({ active: row.active, code: row.code, name: row.name, roleType: row.roleType, classes });
      console.log('Terprovisi guru: ' + row.code + ' (UID ' + user.uid + ')');
    }
  } finally { await app.delete(); }
}

main().catch(error => { console.error('Provisioning guru gagal:', error.message); process.exitCode = 1; });