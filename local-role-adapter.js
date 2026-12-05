'use strict';

/**
 * LOCAL-ONLY role view adapter for synthetic fixtures and UI-shape experiments.
 *
 * SECURITY WARNING:
 * This module is NOT authentication or authorization. Its filters run in the
 * caller's process and can be bypassed by a modified client. Never pass live
 * production records to it as a substitute for Firebase Rules or trusted APIs.
 * Inputs must already be scoped by a server-enforced identity/role boundary.
 * No Firebase, network, browser storage, or persistence is used here.
 */
const contract = require('./role-data-contract.js');

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function createLocalRoleViewAdapter(dataset) {
  const source = isRecord(dataset) ? dataset : {};

  function list(key) {
    return Array.isArray(source[key]) ? source[key] : [];
  }

  function guardianView(linkedNis) {
    if (typeof linkedNis !== 'string' || !linkedNis.trim()) {
      return { student: null, permits: [], payments: [] };
    }
    const nis = linkedNis.trim();
    const student = list('students').find(row => isRecord(row) && row.nis === nis);
    if (!student) return { student: null, permits: [], payments: [] };

    return {
      student: contract.projectGuardianStudent(student),
      permits: contract.projectGuardianPermits(
        list('permits').filter(row => isRecord(row) && row.nis === nis)
      ),
      payments: contract.projectGuardianPayments(
        list('payments').filter(row => isRecord(row) && row.nis === nis)
      )
    };
  }

  function teacherView(teacherCode, assignedClasses) {
    if (typeof teacherCode !== 'string' || !teacherCode.trim() ||
        !Array.isArray(assignedClasses) ||
        !assignedClasses.every(value => typeof value === 'string')) {
      return { teacher: null, attendance: [] };
    }
    const code = teacherCode.trim();
    const teacher = list('teachers').find(row => isRecord(row) && row.code === code);
    if (!teacher) return { teacher: null, attendance: [] };

    const allowedClasses = new Set(assignedClasses);
    return {
      teacher: contract.projectTeacherProfile(teacher),
      attendance: list('attendanceLogs')
        .filter(row => isRecord(row) &&
          allowedClasses.has(row.kelas) &&
          (!row.teacherCode || row.teacherCode === code))
        .map(row => ({
          id: row.id,
          nis: row.nis,
          kelas: row.kelas,
          mapel: row.mapel,
          date: row.date,
          status: row.status
        }))
    };
  }

  return Object.freeze({ guardianView, teacherView });
}

module.exports = Object.freeze({ createLocalRoleViewAdapter });
