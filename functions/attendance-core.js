'use strict';

const ALLOWED_MODES = new Set(['sekolah', 'pondok', 'mapel']);
const ALLOWED_STATUSES = new Set(['Tepat Waktu', 'Terlambat', 'Sakit', 'Izin', 'Alpa']);

function cleanText(value, max = 120) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00.000Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function validateAttendanceInput(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, reason: 'invalid-payload' };
  const nis = cleanText(data.nis, 24);
  const kelas = cleanText(data.kelas, 80);
  const mapel = cleanText(data.mapel, 80);
  const topic = cleanText(data.topic, 160);
  const mode = cleanText(data.mode, 16);
  const status = cleanText(data.status, 24);
  const date = cleanText(data.isoDate, 10);
  const time = cleanText(data.time, 5);
  const requestId = cleanText(data.requestId, 80);

  if (!/^\d{5,20}$/.test(nis)) return { ok: false, reason: 'invalid-nis' };
  if (!ALLOWED_MODES.has(mode)) return { ok: false, reason: 'invalid-mode' };
  if (!ALLOWED_STATUSES.has(status)) return { ok: false, reason: 'invalid-status' };
  if (!kelas || !validDate(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { ok: false, reason: 'invalid-session' };
  if (mode === 'mapel' && !mapel) return { ok: false, reason: 'missing-subject' };
  if (!/^[A-Za-z0-9_-]{12,80}$/.test(requestId)) return { ok: false, reason: 'invalid-request-id' };

  return { ok: true, value: { nis, kelas, mapel, topic, mode, status, isoDate: date, time, requestId } };
}

function teacherCanRecord(teacher, attendance, student) {
  if (!teacher || teacher.active !== true || !Array.isArray(teacher.classes)) return false;
  if (!teacher.classes.includes(attendance.kelas)) return false;
  if (attendance.mode === 'mapel') {
    if (teacher.roleType !== 'sekolah' || !Array.isArray(teacher.subjects) || !teacher.subjects.includes(attendance.mapel)) return false;
  } else if (attendance.mode === 'pondok') {
    if (teacher.roleType !== 'pondok') return false;
  } else if (teacher.roleType !== 'sekolah') {
    return false;
  }

  const studentClasses = attendance.mode === 'pondok'
    ? [student && student.pondokKelas]
    : [student && student.kelas, student && student.jenjang];
  return studentClasses.some(value => typeof value === 'string' && value.trim() === attendance.kelas);
}

function sameRequest(existing, incoming) {
  return Boolean(existing &&
    existing.requestId === incoming.requestId &&
    existing.nis === incoming.nis &&
    existing.teacherUid === incoming.teacherUid &&
    existing.mode === incoming.mode &&
    existing.kelas === incoming.kelas &&
    existing.mapel === incoming.mapel &&
    existing.topic === incoming.topic &&
    existing.isoDate === incoming.isoDate &&
    existing.time === incoming.time &&
    existing.status === incoming.status);
}

module.exports = { ALLOWED_MODES, ALLOWED_STATUSES, cleanText, validDate, validateAttendanceInput, teacherCanRecord, sameRequest };
