// Ambiguity-free alphabet (excludes 0, O, 1, I, L)
export const SAFE_ID_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const SHORT_ID_REGEX = /^[A-HJ-NP-Z2-9]{6}$/;
export const LEGACY_ALP_ID_REGEX = /^ALP-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
export const ANY_USER_ID_REGEX = /^(ALP-[A-Z0-9]{4}-[A-Z0-9]{4}|[A-HJ-NP-Z2-9]{6})$/;

const STORAGE_ID_KEY = 'alpan_user_id_v1';
const STORAGE_LEGACY_ID_KEY = 'alpan_legacy_user_id_v1';
const STORAGE_REF_KEY = 'alpan_referred_by_v1';
const STORAGE_VIP_URL_KEY = 'alpan_vip_url_v1';
const STORAGE_VIP_FLAG_KEY = 'alpan_vip_unlocked_v1';
const STORAGE_VIP_CODE_KEY = 'alpan_vip_code_v1';
const STORAGE_REFERRAL_COUNT_KEY = 'alpan_paid_referrals_v1';

const IDB_NAME = 'alpan_identity_db';
const IDB_STORE = 'profile';
const IDB_KEY = 'persistent_user_id';

export function isValidUserId(raw: string): boolean {
  return SHORT_ID_REGEX.test(raw.trim().toUpperCase());
}

export function isLegacyAlpId(raw: string): boolean {
  return LEGACY_ALP_ID_REGEX.test(raw.trim().toUpperCase());
}

function generateShortUserId(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += SAFE_ID_ALPHABET[bytes[i] % SAFE_ID_ALPHABET.length];
  }
  return out;
}

function readCookie(name: string): string | null {
  try {
    const prefix = `${encodeURIComponent(name)}=`;
    for (const part of document.cookie.split(';')) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        return decodeURIComponent(trimmed.slice(prefix.length));
      }
    }
  } catch {
    // Ignore cookie errors
  }
  return null;
}

function writeCookie(name: string, val: string): void {
  try {
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(val)}; Max-Age=31536000; path=/; SameSite=Lax`;
  } catch {
    // Ignore cookie errors
  }
}

function writeMirror(key: string, val: string): void {
  try {
    window.localStorage.setItem(key, val);
  } catch {
    // Ignore
  }
  try {
    window.sessionStorage.setItem(key, val);
  } catch {
    // Ignore
  }
  writeCookie(key, val);
}

function readMirror(key: string): string | null {
  try {
    const ls = window.localStorage.getItem(key);
    if (ls !== null) return ls;
  } catch {
    // Ignore
  }
  try {
    const ss = window.sessionStorage.getItem(key);
    if (ss !== null) return ss;
  } catch {
    // Ignore
  }
  return readCookie(key);
}

function openIdentityDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readIdbUserId(): Promise<string | null> {
  const db = await openIdentityDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        const val = typeof req.result === 'string' ? req.result.trim().toUpperCase() : null;
        if (val && isLegacyAlpId(val)) {
          writeMirror(STORAGE_LEGACY_ID_KEY, val);
          resolve(null);
          return;
        }
        resolve(val && isValidUserId(val) ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeIdbUserId(id: string): Promise<void> {
  const db = await openIdentityDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(id, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function getOrInitUserIdSync(): string {
  const existing = readMirror(STORAGE_ID_KEY);
  if (existing) {
    const clean = existing.trim().toUpperCase();
    if (isValidUserId(clean)) {
      writeMirror(STORAGE_ID_KEY, clean);
      return clean;
    }
    if (isLegacyAlpId(clean)) {
      writeMirror(STORAGE_LEGACY_ID_KEY, clean);
    }
  }
  const fresh = generateShortUserId();
  writeMirror(STORAGE_ID_KEY, fresh);
  return fresh;
}

export async function ensurePersistentUserId(syncCandidate?: string): Promise<string> {
  const fromMirror = readMirror(STORAGE_ID_KEY);
  if (fromMirror && isLegacyAlpId(fromMirror)) {
    writeMirror(STORAGE_LEGACY_ID_KEY, fromMirror.trim().toUpperCase());
  }
  const fromIdb = await readIdbUserId();

  let chosen =
    (fromIdb && isValidUserId(fromIdb) ? fromIdb : null) ||
    (fromMirror && isValidUserId(fromMirror) ? fromMirror.trim().toUpperCase() : null) ||
    (syncCandidate && isValidUserId(syncCandidate) ? syncCandidate.trim().toUpperCase() : null) ||
    generateShortUserId();

  chosen = chosen.trim().toUpperCase();
  writeMirror(STORAGE_ID_KEY, chosen);
  await writeIdbUserId(chosen);
  return chosen;
}

export async function registerAndSyncProfile(
  candidateId: string,
  referredBy: string | null
): Promise<{
  userId: string;
  paidReferrals: number;
  vipUnlocked: boolean;
  vipUrl: string | null;
}> {
  const fallback = getStoredVipState();
  const legacyId = readMirror(STORAGE_LEGACY_ID_KEY);
  try {
    const res = await fetch('/api/profile/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        candidateId,
        legacyId: legacyId && isLegacyAlpId(legacyId) ? legacyId : undefined,
        referredBy: referredBy || undefined,
      }),
    });
    if (!res.ok) {
      return { userId: candidateId, ...fallback };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      userId?: string;
      paidReferrals?: number;
      vipUnlocked?: boolean;
      vipUrl?: string | null;
    };
    const syncedId = data.userId && isValidUserId(data.userId) ? data.userId : candidateId;
    if (syncedId !== candidateId) {
      writeMirror(STORAGE_ID_KEY, syncedId);
      await writeIdbUserId(syncedId);
    }
    if (legacyId) {
      writeMirror(STORAGE_LEGACY_ID_KEY, '');
    }
    const paidReferrals = typeof data.paidReferrals === 'number' ? data.paidReferrals : fallback.paidReferrals;
    const vipUnlocked = Boolean(data.vipUnlocked) || fallback.vipUnlocked || paidReferrals >= 3;
    const vipUrl = data.vipUrl || fallback.vipUrl;
    saveStoredVipState({
      paidReferrals,
      vipUnlocked,
      vipUrl,
    });
    return {
      userId: syncedId,
      paidReferrals,
      vipUnlocked,
      vipUrl,
    };
  } catch {
    return { userId: candidateId, ...fallback };
  }
}

export function captureReferralParam(ownId: string): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const refRaw = params.get('ref');
    if (refRaw) {
      const cleanRef = refRaw.trim().toUpperCase();
      if (ANY_USER_ID_REGEX.test(cleanRef) && cleanRef !== ownId) {
        writeMirror(STORAGE_REF_KEY, cleanRef);
        return cleanRef;
      }
    }
  } catch {
    // Ignore URL errors
  }
  const saved = readMirror(STORAGE_REF_KEY);
  return saved && ANY_USER_ID_REGEX.test(saved) && saved !== ownId ? saved : null;
}

export function buildReferralLink(userId: string): string {
  try {
    const url = new URL(window.location.href);
    url.search = `?ref=${encodeURIComponent(userId)}`;
    url.hash = '';
    return url.toString();
  } catch {
    return `?ref=${encodeURIComponent(userId)}`;
  }
}

export function buildVipLaunchUrl(
  baseVipUrl: string | null,
  userId: string,
  vipCode?: string | null
): string | null {
  if (!baseVipUrl) return null;
  const trimmed = baseVipUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    // Avoid attaching params to Telegram bot/support placeholder links
    if (parsed.hostname === 't.me' || parsed.hostname.endsWith('.t.me')) {
      return parsed.toString();
    }
    if (isValidUserId(userId)) {
      parsed.searchParams.set('uid', userId);
    }
    const storedCode = vipCode || readMirror(STORAGE_VIP_CODE_KEY);
    if (storedCode && storedCode.trim().length >= 6) {
      parsed.searchParams.set('code', storedCode.trim().toUpperCase());
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

export function getStoredVipState(): {
  vipUnlocked: boolean;
  vipUrl: string | null;
  vipCode: string | null;
  paidReferrals: number;
} {
  const unlocked = readMirror(STORAGE_VIP_FLAG_KEY) === '1';
  const vipUrl = readMirror(STORAGE_VIP_URL_KEY);
  const vipCode = readMirror(STORAGE_VIP_CODE_KEY);
  const refs = Number(readMirror(STORAGE_REFERRAL_COUNT_KEY) || '0');
  return {
    vipUnlocked: unlocked,
    vipUrl: vipUrl && vipUrl.length > 0 ? vipUrl : null,
    vipCode: vipCode && vipCode.length > 0 ? vipCode : null,
    paidReferrals: Number.isFinite(refs) && refs >= 0 ? refs : 0,
  };
}

export function saveStoredVipState(state: {
  vipUnlocked?: boolean;
  vipUrl?: string | null;
  vipCode?: string | null;
  paidReferrals?: number;
}): void {
  if (typeof state.vipUnlocked === 'boolean') {
    writeMirror(STORAGE_VIP_FLAG_KEY, state.vipUnlocked ? '1' : '0');
  }
  if (typeof state.vipUrl === 'string' && state.vipUrl.trim().length > 0) {
    writeMirror(STORAGE_VIP_URL_KEY, state.vipUrl.trim());
  }
  if (typeof state.vipCode === 'string' && state.vipCode.trim().length > 0) {
    writeMirror(STORAGE_VIP_CODE_KEY, state.vipCode.trim().toUpperCase());
  }
  if (typeof state.paidReferrals === 'number' && Number.isFinite(state.paidReferrals)) {
    writeMirror(STORAGE_REFERRAL_COUNT_KEY, String(Math.max(0, Math.round(state.paidReferrals))));
  }
}
