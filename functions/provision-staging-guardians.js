'use strict';

// Run locally with a staging-only service-account key.
// Dry-run is the default. Pass --apply to create/update Firebase Auth users
// and write guardian UID mappings to the staging Realtime Database.
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getDatabase } = require('firebase-admin/database');

const PROJECT_ID = 'sipontren-staging';
const DATABASE_URL = 'https://sipontren-staging-default-rtdb.asia-southeast1.firebasedatabase.app';

function loginEmail(nis) {
  const encoded = Buffer.from(nis, 'utf8').toString('base64url');
  return 'wali-' + encoded + '@sipontren-staging.firebaseapp.com';
}

function validateRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('Input harus berupa array guardians yang tidak kosong.');
  const seen = new Set();
  return rows.map((row, index) => {
    const nis = typeof row.nis === 'string' ? row.nis.trim() : '';
    const pin = row.pin;
    if (!/^[A-Za-z0-9-]{3,32}$/.test(nis)) throw new Error('NIS tidak valid pada baris ' + (index + 1));
    if (typeof pin !== 'string' || !/^\d{6,12}$/.test(pin)) throw new Error('PIN harus 6–12 angka pada NIS ' + nis);
    if (seen.has(nis)) throw new Error('NIS duplikat: ' + nis);
    seen.add(nis);
    return { nis, pin, active: row.active !== false };
  });
}

async function main() {
  const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const inputPath = process.argv.slice(2).find(arg => !arg.startsWith('--'));
  const apply = process.argv.includes('--apply');
  if (!keyPath || !inputPath) {
    throw new Error('Gunakan GOOGLE_APPLICATION_CREDENTIALS=/lokasi/key.json node functions/provision-staging-guardians.js input.json [--apply]');
  }
  const key = JSON.parse(fs.readFileSync(path.resolve(keyPath), 'utf8'));
  if (key.project_id !== PROJECT_ID) throw new Error('DITOLAK: service account bukan milik project staging ' + PROJECT_ID);
  const input = JSON.parse(fs.readFileSync(path.resolve(inputPath), 'utf8'));
  const guardians = validateRows(input.guardians);

  console.log((apply ? 'APPLY' : 'DRY-RUN') + ' — project: ' + PROJECT_ID);
  for (const row of guardians) console.log(row.nis + ' -> ' + loginEmail(row.nis) + ' (' + (row.active ? 'aktif' : 'nonaktif') + ')');
  if (!apply) {
    console.log('Belum ada perubahan. Tambahkan --apply hanya setelah memeriksa daftar NIS dan memastikan input berisi data staging/dummy.');
    return;
  }

  const app = initializeApp({ credential: cert(key), databaseURL: DATABASE_URL });
  const auth = getAuth(app);
  const db = getDatabase(app);
  try {
    for (const row of guardians) {
      const email = loginEmail(row.nis);
      let user;
      try {
        user = await auth.getUserByEmail(email);
        user = await auth.updateUser(user.uid, { password: row.pin, disabled: !row.active });
      } catch (error) {
        if (error.code !== 'auth/user-not-found') throw error;
        user = await auth.createUser({ email, password: row.pin, disabled: !row.active });
      }
      await db.ref('authorization/guardians/' + user.uid + '/students/' + row.nis).set(row.active);
      console.log('Terprovisi: ' + row.nis + ' (UID ' + user.uid + ')');
    }
  } finally {
    await app.delete();
  }
}

main().catch(error => {
  console.error('Provisioning gagal:', error.message);
  process.exitCode = 1;
});
