const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getDatabase } = require("firebase-admin/database");
const { defineSecret } = require("firebase-functions/params");
const {
  normalizeNis, validNis, normalizeTeacherCode, validTeacherCode, validPin, safeEqualHex, derivePinHash,
  rateLimitKey, nextRateLimitState, isBlocked
} = require("./auth-core");

initializeApp();

const REGION = "asia-southeast1";
const WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_KEY_SECRET = defineSecret("RATE_LIMIT_KEY_SECRET");

async function isRateLimited(ref, now) {
  const result = await ref.transaction((current) => {
    if (!current || now - current.windowStartedAt >= WINDOW_MS) {
      return { windowStartedAt: now, failures: 0, blockedUntil: 0 };
    }
    return current;
  });
  const state = result.snapshot.val();
  return isBlocked(state, now);
}

async function recordFailure(ref, now) {
  await ref.transaction((current) => nextRateLimitState(current, now));
}

exports.guardianSignIn = onCall(
  {
    region: REGION,
    enforceAppCheck: true,
    secrets: [RATE_LIMIT_KEY_SECRET]
  },
  async (request) => {
    const nis = normalizeNis(request.data && request.data.nis);
    const pin = request.data && request.data.pin;

    if (!validNis(nis) || !validPin(pin)) {
      throw new HttpsError("invalid-argument", "NIS atau PIN tidak valid.");
    }

    const db = getDatabase();
    const ip = request.rawRequest && request.rawRequest.ip;
    let limitRef;
    try {
      limitRef = db.ref("authRateLimits/guardianSignIn/" + rateLimitKey(nis, ip, RATE_LIMIT_KEY_SECRET.value()));
      if (await isRateLimited(limitRef, Date.now())) {
        throw new HttpsError("resource-exhausted", "Login sementara dibatasi. Coba lagi nanti.");
      }

      // Credentials and UID mapping are server-owned. Never expose this node to clients.
      const credentialSnapshot = await db.ref("authPrivate/guardianCredentials/" + nis).get();
      const credential = credentialSnapshot.val();
      let valid = Boolean(
        credential &&
        credential.active === true &&
        typeof credential.uid === "string" &&
        typeof credential.pinSalt === "string" &&
        typeof credential.pinHash === "string"
      );

      if (valid) {
        const candidateHash = await derivePinHash(pin, credential.pinSalt);
        valid = safeEqualHex(candidateHash, credential.pinHash);
      }

      if (!valid) {
        await recordFailure(limitRef, Date.now());
        throw new HttpsError("unauthenticated", "NIS atau PIN salah.");
      }

      // The UID and role come only from the protected server-side credential record.
      const customToken = await getAuth().createCustomToken(credential.uid, {
        role: "guardian"
      });
      await limitRef.remove();
      return { token: customToken, nis };
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      console.error("guardianSignIn failed", error);
      throw new HttpsError("internal", "Login belum dapat diproses. Coba lagi nanti.");
    }
  }
);


exports.teacherSignIn = onCall(
  {
    region: REGION,
    enforceAppCheck: true,
    secrets: [RATE_LIMIT_KEY_SECRET]
  },
  async (request) => {
    const code = normalizeTeacherCode(request.data && request.data.code);
    const pin = request.data && request.data.pin;
    if (!validTeacherCode(code) || !validPin(pin)) {
      throw new HttpsError("invalid-argument", "Kode guru atau PIN tidak valid.");
    }

    const db = getDatabase();
    const ip = request.rawRequest && request.rawRequest.ip;
    let limitRef;
    try {
      limitRef = db.ref("authRateLimits/teacherSignIn/" + rateLimitKey(code, ip, RATE_LIMIT_KEY_SECRET.value()));
      if (await isRateLimited(limitRef, Date.now())) {
        throw new HttpsError("resource-exhausted", "Login sementara dibatasi. Coba lagi nanti.");
      }

      // Both credential and authorization mapping are provisioned server-side.
      const credentialSnap = await db.ref("authPrivate/teacherCredentials/" + code).get();
      const credential = credentialSnap.val();
      let valid = Boolean(
        credential &&
        credential.active === true &&
        credential.code === code &&
        typeof credential.uid === "string" &&
        typeof credential.pinSalt === "string" &&
        typeof credential.pinHash === "string"
      );

      let teacher = null;
      if (valid) {
        const candidateHash = await derivePinHash(pin, credential.pinSalt);
        valid = safeEqualHex(candidateHash, credential.pinHash);
      }
      if (valid) {
        const teacherSnap = await db.ref("authorization/teachers/" + credential.uid).get();
        teacher = teacherSnap.val();
        valid = Boolean(
          teacher &&
          teacher.active === true &&
          teacher.code === code &&
          Array.isArray(teacher.classes) &&
          typeof teacher.roleType === "string" &&
          (teacher.roleType === "sekolah" || teacher.roleType === "pondok")
        );
      }

      if (!valid) {
        await recordFailure(limitRef, Date.now());
        throw new HttpsError("unauthenticated", "Kode guru atau PIN salah.");
      }

      const customToken = await getAuth().createCustomToken(credential.uid, {
        role: "teacher"
      });
      await limitRef.remove();
      return {
        token: customToken,
        teacher: {
          code: teacher.code,
          name: teacher.name || "",
          roleType: teacher.roleType,
          classes: teacher.classes,
          subjects: Array.isArray(teacher.subjects) ? teacher.subjects : []
        }
      };
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      console.error("teacherSignIn failed", error);
      throw new HttpsError("internal", "Login guru belum dapat diproses. Coba lagi nanti.");
    }
  }
);


const {
  validateAttendanceInput,
  teacherCanRecord,
  sameRequest
} = require("./attendance-core");

// Staging contract: authorization/teachers/{uid} is provisioned by a trusted
// admin process and contains { active, code, name, roleType, classes[], subjects[] }.
// Student profiles live at students/{nis}/profile. No browser-supplied teacher
// identity, class assignment, or student name is trusted by this endpoint.
exports.recordStudentAttendance = onCall(
  {
    region: REGION,
    enforceAppCheck: true
  },
  async (request) => {
    if (!request.auth || request.auth.token.role !== "teacher") {
      throw new HttpsError("permission-denied", "Akun guru diperlukan.");
    }

    const parsed = validateAttendanceInput(request.data);
    if (!parsed.ok) {
      throw new HttpsError("invalid-argument", "Data absensi tidak valid.");
    }
    const attendance = parsed.value;
    const uid = request.auth.uid;
    const db = getDatabase();

    try {
      const [teacherSnap, studentSnap] = await Promise.all([
        db.ref("authorization/teachers/" + uid).get(),
        db.ref("students/" + attendance.nis + "/profile").get()
      ]);
      const teacher = teacherSnap.val();
      const student = studentSnap.val();

      if (!student || !teacherCanRecord(teacher, attendance, student)) {
        throw new HttpsError("permission-denied", "Guru tidak memiliki akses untuk kelas atau santri ini.");
      }

      const record = {
        id: attendance.requestId,
        requestId: attendance.requestId,
        nis: attendance.nis,
        teacherUid: uid,
        studentName: typeof student.name === "string" ? student.name : "",
        mode: attendance.mode,
        kelas: attendance.kelas,
        mapel: attendance.mapel,
        topic: attendance.topic,
        teacherName: typeof teacher.name === "string" ? teacher.name : "",
        teacherCode: typeof teacher.code === "string" ? teacher.code : "",
        isoDate: attendance.isoDate,
        date: new Date(attendance.isoDate + "T00:00:00.000Z").toLocaleDateString("id-ID", { timeZone: "UTC" }),
        time: attendance.time,
        status: attendance.status,
        createdAt: Date.now()
      };

      const recordRef = db.ref("students/" + attendance.nis + "/attendance/" + attendance.requestId);
      const result = await recordRef.transaction((current) => {
        if (current === null) return record;
        if (sameRequest(current, record)) return current;
        return; // Abort: same idempotency key cannot overwrite another record.
      });

      if (!result.committed && !sameRequest(result.snapshot.val(), record)) {
        throw new HttpsError("already-exists", "ID permintaan sudah digunakan untuk catatan berbeda.");
      }
      return { ok: true, id: attendance.requestId, duplicate: !result.committed };
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      console.error("recordStudentAttendance failed", error);
      throw new HttpsError("internal", "Absensi belum dapat disimpan. Coba lagi nanti.");
    }
  }
);
