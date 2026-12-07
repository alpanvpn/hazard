# Security Specification & Dirty Dozen TDD Payloads

## 1. Data Invariants
1. **Default-Deny Catch-All**: Any path outside `/profiles/{profileId}`, `/issuedCodes/{codeId}`, `/appConfig/{docId}`, and `/admins/{adminUid}` must deny all reads and writes.
2. **Profile Identity & Ownership**:
   - Every `/profiles/{profileId}` document ID must match `^[A-HJ-NP-Z2-9]{6}$` and `incoming().userId == profileId`.
   - `ownerUid` must equal `request.auth.uid` on create and remain immutable on update.
   - Regular signed-in users (`email_verified == true`) may ONLY create their own profile with `paidReferrals == 0` and `vipUnlocked == false`.
   - Regular users may NEVER increment `paidReferrals` or set `vipUnlocked = true`; only `isAdmin()` can modify `paidReferrals`, `vipUnlocked`, `vipUrl`, or delete profiles.
3. **Strict Anti-Shadow Keys & Server Timestamps**:
   - All `create` writes enforce exact `keys().hasAll(...)` + `keys().hasOnly(...)` allowlists.
   - `createdAt == request.time` on create and remains immutable on update; `updatedAt == request.time` on create and update.
4. **Admin-Only Secrets & Code Registry**:
   - `/issuedCodes/{codeId}` contains VIP links and per-ID codes; read/list/create/update/delete are strictly restricted to `isAdmin()`.
   - `/appConfig/{docId}` contains `vipSiteUrl`; reads/writes are restricted to `isAdmin()` (clients receive `vipUrl` only after server-side HMAC verification of their personal code).
   - `/admins/{adminUid}` is strictly `isAdmin()` read-only (`write: if false`).
5. **Email Verification Guard**:
   - Bootstrapped admin email (`i8397571@gmail.com`) and standard verified owner writes strictly require `request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Profile Create**: `auth: null` writing `/profiles/K7M2QX`.
2. **Unverified Email Admin Spoof**: `auth: { uid: 'u1', token: { email: 'i8397571@gmail.com', email_verified: false } }` reading `/issuedCodes/code1`.
3. **Self-VIP Privilege Escalation (Create)**: `auth: verifiedUser` creating `/profiles/K7M2QX` with `vipUnlocked: true`.
4. **Self-Referral Spoof (Create)**: `auth: verifiedUser` creating `/profiles/K7M2QX` with `paidReferrals: 3`.
5. **Shadow Ghost Field Injection**: `auth: verifiedUser` creating `/profiles/K7M2QX` with extra `{ isAdmin: true }`.
6. **ID Poisoning (>128 chars / invalid format)**: `auth: verifiedUser` writing `/profiles/INVALID_LONG_ID...`.
7. **OwnerUid Spoofing**: `auth: { uid: 'attacker' }` creating `/profiles/K7M2QX` with `ownerUid: 'victim'`.
8. **Fake Client Timestamp**: `auth: verifiedUser` creating `/profiles/K7M2QX` with `createdAt: '2026-01-01T00:00:00Z'` instead of `request.time`.
9. **Owner Self-Updating `paidReferrals`**: `auth: ownerUser` updating `/profiles/K7M2QX` `{ paidReferrals: 3, updatedAt: serverTimestamp }`.
10. **Non-Owner Reading Another User's Profile**: `auth: userB` calling `get` or `list` on `/profiles/M9P4TR`.
11. **Regular User Creating Issued Code**: `auth: verifiedUser` writing `/issuedCodes/c1`.
12. **Regular User Reading VIP Config / Modifying Admins**: `auth: verifiedUser` reading `/appConfig/vipAccess` or writing `/admins/myUid`.
