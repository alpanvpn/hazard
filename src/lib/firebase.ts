import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const SHORT_ID_REGEX = /^[A-HJ-NP-Z2-9]{6}$/;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function subscribeFirebaseAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function signInWithGoogle(): Promise<User | null> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export function isFirebaseAdminUser(user: User | null): boolean {
  return Boolean(
    user &&
      user.emailVerified &&
      user.email &&
      user.email.toLowerCase() === 'i8397571@gmail.com'
  );
}

export async function syncAdminVipConfigToFirestore(vipSiteUrl: string): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseAdminUser(user)) return;
  const path = 'appConfig/vipAccess';
  const cleanUrl = vipSiteUrl.trim().slice(0, 256);
  const ref = doc(db, 'appConfig', 'vipAccess');
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        vipSiteUrl: cleanUrl,
        botUrl: 'https://t.me/AlpanVPNrobot?start=alpan',
        channelUrl: 'https://t.me/alpanhazard',
        adminTelegram: '@aitral',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        vipSiteUrl: cleanUrl,
        botUrl: 'https://t.me/AlpanVPNrobot?start=alpan',
        channelUrl: 'https://t.me/alpanhazard',
        adminTelegram: '@aitral',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAdminVipConfigFromFirestore(): Promise<string | null> {
  const user = auth.currentUser;
  if (!isFirebaseAdminUser(user)) return null;
  const path = 'appConfig/vipAccess';
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'vipAccess'));
    if (!snap.exists()) return null;
    const data = snap.data() as { vipSiteUrl?: unknown };
    return typeof data.vipSiteUrl === 'string' ? data.vipSiteUrl : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncProfileToFirestore(profile: {
  userId: string;
  paidReferrals: number;
  vipUnlocked: boolean;
  vipUrl?: string;
  referredBy?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseAdminUser(user) || !user) return;
  const cleanId = profile.userId.trim().toUpperCase();
  if (!SHORT_ID_REGEX.test(cleanId)) return;

  const path = `profiles/${cleanId}`;
  const ref = doc(db, 'profiles', cleanId);
  try {
    const existingSnap = await getDoc(ref);
    const safeRefs = Math.max(0, Math.min(10000, Math.round(profile.paidReferrals)));
    const safeVipUrl =
      typeof profile.vipUrl === 'string' && profile.vipUrl.trim().length > 0
        ? profile.vipUrl.trim().slice(0, 256)
        : undefined;
    const safeReferredBy =
      typeof profile.referredBy === 'string' && profile.referredBy.trim().length > 0
        ? profile.referredBy.trim().toUpperCase().slice(0, 13)
        : undefined;

    if (existingSnap.exists()) {
      const updatePayload: Record<string, unknown> = {
        paidReferrals: safeRefs,
        vipUnlocked: Boolean(profile.vipUnlocked),
        updatedAt: serverTimestamp(),
      };
      if (safeVipUrl !== undefined) updatePayload.vipUrl = safeVipUrl;
      if (safeReferredBy !== undefined) updatePayload.referredBy = safeReferredBy;
      await updateDoc(ref, updatePayload);
    } else {
      const createPayload: Record<string, unknown> = {
        userId: cleanId,
        ownerUid: user.uid,
        paidReferrals: safeRefs,
        vipUnlocked: Boolean(profile.vipUnlocked),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (safeVipUrl !== undefined) createPayload.vipUrl = safeVipUrl;
      if (safeReferredBy !== undefined) createPayload.referredBy = safeReferredBy;
      await setDoc(ref, createPayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncIssuedCodeToFirestore(entry: {
  codeId: string;
  targetUserId: string;
  codePreview: string;
  vipUrl: string;
  status: 'active' | 'redeemed' | 'revoked';
}): Promise<void> {
  const user = auth.currentUser;
  if (!isFirebaseAdminUser(user) || !user) return;
  const cleanTargetId = entry.targetUserId.trim().toUpperCase();
  if (!SHORT_ID_REGEX.test(cleanTargetId)) return;
  const cleanCodeId = entry.codeId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  if (cleanCodeId.length < 4) return;

  const path = `issuedCodes/${cleanCodeId}`;
  const ref = doc(db, 'issuedCodes', cleanCodeId);
  try {
    const snap = await getDoc(ref);
    const safeUrl = (entry.vipUrl || 'https://t.me/aitral').trim().slice(0, 256);
    if (snap.exists()) {
      await updateDoc(ref, {
        status: entry.status,
        vipUrl: safeUrl,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        codeId: cleanCodeId,
        targetUserId: cleanTargetId,
        codePreview: entry.codePreview.trim().slice(0, 64),
        vipUrl: safeUrl,
        status: entry.status,
        issuedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAdminSnapshotFromFirestore(): Promise<{
  profiles: Array<{
    userId: string;
    paidReferrals: number;
    vipUnlocked: boolean;
    vipUrl?: string;
    referredBy?: string;
  }>;
  issuedCodes: Array<{
    codeId: string;
    codePreview: string;
    targetUserId: string;
    vipUrl: string;
    status: 'active' | 'revoked';
  }>;
} | null> {
  const user = auth.currentUser;
  if (!isFirebaseAdminUser(user)) return null;
  try {
    const [profSnap, codeSnap] = await Promise.all([
      getDocs(query(collection(db, 'profiles'), orderBy('updatedAt', 'desc'), limit(200))),
      getDocs(query(collection(db, 'issuedCodes'), orderBy('createdAt', 'desc'), limit(60))),
    ]);
    const profiles = profSnap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        userId: String(data.userId || d.id),
        paidReferrals: Number(data.paidReferrals || 0),
        vipUnlocked: Boolean(data.vipUnlocked),
        vipUrl: typeof data.vipUrl === 'string' ? data.vipUrl : undefined,
        referredBy: typeof data.referredBy === 'string' ? data.referredBy : undefined,
      };
    });
    const issuedCodes = codeSnap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        codeId: String(data.codeId || d.id),
        codePreview: String(data.codePreview || ''),
        targetUserId: String(data.targetUserId || ''),
        vipUrl: String(data.vipUrl || ''),
        status: data.status === 'revoked' ? ('revoked' as const) : ('active' as const),
      };
    });
    return { profiles, issuedCodes };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'profiles');
  }
}
