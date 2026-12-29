# Security Specification — Employee Attendance Management System

## 1. Data Invariants
1. **Verified Identity**: Every authenticated read/write requires `request.auth != null && request.auth.token.email_verified == true`.
2. **No Self-Assigned Privilege**: New users registering `/users/{userId}` can only set `role: "pending"`, unless their verified email equals the bootstrapped HR Admin (`taufiq.ali@des-pk.com`).
3. **PII Isolation**: User email addresses live in `/users/{userId}/private/info` (readable only by the owner or HR Admin). Employee national ID (`cnic`) lives in `/employees/{employeeId}/private/info` (readable and writable strictly by HR Admin).
4. **Relational Integrity**: Attendance and leave records must reference an existing `/employees/{employeeId}` document. Employees must reference an existing `/shifts/{shiftId}` document.
5. **Operator Write Containment**: Operators can create daily check-in records and update ONLY `['checkOut', 'updatedAt']` on records where `existing().checkOut == ''` (terminal state lock on check-out for operators). Only HR Admins can edit `checkIn`, delete attendance logs, manage employees, shifts, leaves, settings, or approve user roles.
6. **Temporal Integrity**: `createdAt`, `requestedAt`, and `updatedAt` must equal `request.time`. Immortal fields (`createdAt`, `createdBy`, `recordedBy`, `uid`, `id`, `employeeId`, `date`) cannot change on update.
7. **Strict Keys & Size Bounds**: Every write validates required/allowed keys (`hasAll` + `hasOnly`), regex IDs (`^[a-zA-Z0-9_\-]+$`), string lengths, and bounded arrays (`offDays.size() <= 7`).

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Admin Escalation**: Pending user creates `/users/u1` with `{ role: "hr" }`.
2. **Email Spoofing**: Unverified user (`email_verified: false`) with email `taufiq.ali@des-pk.com` attempts to list `/employees`.
3. **Shadow Field Injection**: HR creates `/employees/EMP-1` with extra ghost field `isSuperAdmin: true`.
4. **Orphan Attendance Record**: Operator creates `/attendance/MISSING_2026-12-29` referencing nonexistent `employeeId: "MISSING"`.
5. **Operator Check-In Tampering**: Operator updates `/attendance/E1_2026-12-29` to alter `checkIn` from `"09:45"` to `"08:55"`.
6. **Operator Double Check-Out Overwrite**: Operator updates `/attendance/E1_2026-12-29` when `existing().checkOut` is already `"17:05"`.
7. **Operator Reading Sensitive CNIC**: Operator attempts `get` on `/employees/E1/private/info`.
8. **Operator Reading Leave Reasons**: Operator attempts `list` on `/leaves`.
9. **Pending User Listing Employees**: Unapproved user (`role: "pending"`) attempts `list` on `/employees`.
10. **ID Poisoning**: HR attempts `create` on `/employees/` + 200-char string with spaces and `$`.
11. **Fake Client Timestamp**: HR creates `/shifts/S1` with client-forged `createdAt: "2020-01-01T00:00:00Z"`.
12. **Array Overflow / Invalid OffDays**: HR creates `/shifts/S2` with `offDays: [0,1,2,3,4,5,6,7,8]`.
