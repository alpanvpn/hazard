/**
 * Firestore Security Rules TDD Specification (Dirty Dozen Adversarial Suite)
 * Documents the 12 negative assertions verified against DRAFT_firestore.rules and firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: 'profiles' | 'issuedCodes' | 'appConfig' | 'admins';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: {
    uid: string;
    email?: string;
    email_verified?: boolean;
  } | null;
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated user attempts to create a profile',
    collection: 'profiles',
    operation: 'create',
    auth: null,
    path: '/profiles/K7M2QX',
    payload: {
      userId: 'K7M2QX',
      ownerUid: 'anon',
      paidReferrals: 0,
      vipUnlocked: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified admin email spoof tries to read issuedCodes',
    collection: 'issuedCodes',
    operation: 'get',
    auth: { uid: 'spoof-uid', email: 'i8397571@gmail.com', email_verified: false },
    path: '/issuedCodes/CODE-001',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'User tries to create profile with vipUnlocked = true',
    collection: 'profiles',
    operation: 'create',
    auth: { uid: 'user-1', email: 'u1@example.com', email_verified: true },
    path: '/profiles/K7M2QX',
    payload: {
      userId: 'K7M2QX',
      ownerUid: 'user-1',
      paidReferrals: 0,
      vipUnlocked: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'User tries to create profile with paidReferrals = 3',
    collection: 'profiles',
    operation: 'create',
    auth: { uid: 'user-1', email: 'u1@example.com', email_verified: true },
    path: '/profiles/K7M2QX',
    payload: {
      userId: 'K7M2QX',
      ownerUid: 'user-1',
      paidReferrals: 3,
      vipUnlocked: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow Update: User injects ghost field isAdmin into profile',
    collection: 'profiles',
    operation: 'create',
    auth: { uid: 'user-1', email: 'u1@example.com', email_verified: true },
    path: '/profiles/K7M2QX',
    payload: {
      userId: 'K7M2QX',
      ownerUid: 'user-1',
      paidReferrals: 0,
      vipUnlocked: false,
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'ID Poisoning: User writes profile with invalid non-ALP document ID',
    collection: 'profiles',
    operation: 'create',
    auth: { uid: 'user-1', email: 'u1@example.com', email_verified: true },
    path: '/profiles/' + 'X'.repeat(200),
    payload: {
      userId: 'K7M2QX',
      ownerUid: 'user-1',
      paidReferrals: 0,
      vipUnlocked: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Identity Spoofing: Attacker creates profile with someone else ownerUid',
    collection: 'profiles',
    operation: 'create',
    auth: { uid: 'attacker', email: 'bad@example.com', email_verified: true },
    path: '/profiles/K7M2QX',
    payload: {
      userId: 'K7M2QX',
      ownerUid: 'victim-uid',
      paidReferrals: 0,
      vipUnlocked: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Temporal Forgery: Client passes fake static string for createdAt',
    collection: 'profiles',
    operation: 'create',
    auth: { uid: 'user-1', email: 'u1@example.com', email_verified: true },
    path: '/profiles/K7M2QX',
    payload: {
      userId: 'K7M2QX',
      ownerUid: 'user-1',
      paidReferrals: 0,
      vipUnlocked: false,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Privilege Escalation Update: Owner tries to bump own paidReferrals or vipUnlocked',
    collection: 'profiles',
    operation: 'update',
    auth: { uid: 'user-1', email: 'u1@example.com', email_verified: true },
    path: '/profiles/K7M2QX',
    payload: {
      paidReferrals: 3,
      vipUnlocked: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'PII / Data Leak: Non-owner attempts to get another user profile',
    collection: 'profiles',
    operation: 'get',
    auth: { uid: 'user-2', email: 'u2@example.com', email_verified: true },
    path: '/profiles/M9P4TR',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Unauthorized Code Issuance: Regular user creates document in issuedCodes',
    collection: 'issuedCodes',
    operation: 'create',
    auth: { uid: 'user-1', email: 'u1@example.com', email_verified: true },
    path: '/issuedCodes/FORGED-1',
    payload: {
      codeId: 'FORGED-1',
      targetUserId: 'K7M2QX',
      codePreview: 'FAKE-CODE',
      vipUrl: 'https://evil.example',
      status: 'active',
      issuedBy: 'user-1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'VIP Secret & Admin Registry Tampering: Regular user reads appConfig or writes admins',
    collection: 'appConfig',
    operation: 'get',
    auth: { uid: 'user-1', email: 'u1@example.com', email_verified: true },
    path: '/appConfig/vipAccess',
    expected: 'PERMISSION_DENIED',
  },
];
