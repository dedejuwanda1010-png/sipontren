'use strict';

/**
 * SIPONTREN role data contract (projection layer only).
 *
 * IMPORTANT:
 * - These helpers minimize fields returned to a UI; they do NOT authenticate users.
 * - They do NOT authorize access to records or replace Firebase Rules / trusted APIs.
 * - Callers must obtain records from a server-enforced, role-scoped source first.
 * - Never use a client-supplied NIS, teacher code, or role as proof of identity.
 */
(function attachRoleDataContract(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SipontrenRoleDataContract = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createRoleDataContract() {
  const FIELDS = Object.freeze({
    guardianStudent: Object.freeze([
      'nis', 'name', 'jenjang', 'kelas', 'pondokKelas', 'kamar',
      'category', 'customMonthlyFee'
    ]),
    teacherProfile: Object.freeze([
      'code', 'name', 'mapel', 'kelas'
    ]),
    guardianPermit: Object.freeze([
      'id', 'type', 'letterNo', 'outDate', 'returnDate', 'status', 'returnedAt'
    ]),
    guardianPayment: Object.freeze([
      'id', 'month', 'varKey', 'amount', 'date', 'status'
    ]),
    publishedAnnouncement: Object.freeze([
      'id', 'title', 'content', 'date', 'audience'
    ]),
    publicPpdbStatus: Object.freeze([
      'id', 'status', 'submittedAt'
    ])
  });

  function project(record, allowedFields) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
    const result = {};
    for (const field of allowedFields) {
      if (Object.prototype.hasOwnProperty.call(record, field)) {
        const value = record[field];
        if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
          result[field] = value;
        } else if (Array.isArray(value) && value.every(item => item === null || ['string', 'number', 'boolean'].includes(typeof item))) {
          result[field] = value.slice();
        }
      }
    }
    return result;
  }

  function projectList(records, allowedFields) {
    if (!Array.isArray(records)) return [];
    return records.map(record => project(record, allowedFields)).filter(Boolean);
  }

  return Object.freeze({
    projectGuardianStudent: record => project(record, FIELDS.guardianStudent),
    projectTeacherProfile: record => project(record, FIELDS.teacherProfile),
    projectGuardianPermits: records => projectList(records, FIELDS.guardianPermit),
    projectGuardianPayments: records => projectList(records, FIELDS.guardianPayment),
    projectPublishedAnnouncements: records => projectList(records, FIELDS.publishedAnnouncement),
    projectPublicPpdbStatus: record => project(record, FIELDS.publicPpdbStatus),
    fields: FIELDS
  });
});
