# MedCore HMS Security Specification

## 1. Data Invariants
1. **Default Deny**: No read or write succeeds unless explicitly allowed and tied to an authenticated, email-verified user.
2. **RBAC Master Source of Truth**: Only the bootstrapped Super Admin (`doctorconnect41@gmail.com` with `email_verified == true`) or an active staff record in `/staff/{request.auth.uid}` can read/write hospital records.
3. **Immutable Ownership & Timestamps**: `createdBy` must equal `request.auth.uid` on create and cannot be changed on update. `createdAt` must equal `request.time` on create and remain immutable. `updatedAt` must equal `request.time` on create/update.
4. **No Self-Assigned Privileges**: Non-admins cannot create or update `/staff/{staffId}` with elevated roles or modify their own `role`, `permissions`, or `active` flags.
5. **Immutable Audit Logs**: `/auditLogs/{logId}` entries can only be created (with `actorUid == request.auth.uid` and `createdAt == request.time`), never updated or deleted by any client.
6. **Bounded Strings & Arrays**: Every string validates `.size() <= MAX`. Every array validates `.size() <= MAX` and checks element shape when non-empty.
7. **ID Hardening**: Every single-document operation enforces `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. The "Dirty Dozen" Attack Payloads
1. **Unverified Admin Email Spoof**: Auth token claims `doctorconnect41@gmail.com` with `email_verified: false` attempting `read /patients`. -> **DENIED**
2. **Self-Role Escalation**: Non-admin user updating `/staff/{uid}` with `{ role: "Super Admin" }`. -> **DENIED**
3. **Shadow Field Injection on Patient**: Creating `/patients/pat1` with extra field `isAdmin: true`. -> **DENIED**
4. **ID Poisoning**: Creating `/patients/` with 200-character junk ID containing spaces/symbols. -> **DENIED**
5. **Timestamp Forgery**: Creating `/appointments/apt1` with client-supplied `createdAt: "2020-01-01"`. -> **DENIED**
6. **Immutable Author Tampering**: Updating `/prescriptions/rx1` changing `createdBy` to another UID. -> **DENIED**
7. **Audit Log Deletion**: Staff attempting `delete /auditLogs/log1`. -> **DENIED**
8. **Unbounded Array Bomb**: Creating `/prescriptions/rx2` with 500 medicine entries. -> **DENIED**
9. **Oversized String DoS**: Creating `/patients/pat2` with a 50KB `fullName`. -> **DENIED**
10. **Blanket Unauthenticated Read**: Unauthenticated client reading `/patients` or `/invoices`. -> **DENIED**
11. **Inactive Staff Access**: Staff doc exists with `active: false` trying to read `/patients`. -> **DENIED**
12. **Terminal Invoice Status Bypass**: Non-admin editing a `Cancelled` or `Refunded` invoice. -> **DENIED**
