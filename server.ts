import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_AUTH_ATTEMPTS = 10;

const DATA_DIR = path.resolve(__dirname, '.data');
const STORE_PATH = path.join(DATA_DIR, 'alpan-store.json');

const envSessionSecret = (process.env.SESSION_SECRET || '').trim();
const SESSION_SECRET =
  envSessionSecret.length >= 16 ? envSessionSecret : crypto.randomBytes(32).toString('hex');

const envSigningSecret = (process.env.CODE_SIGNING_SECRET || '').trim();
const FALLBACK_SIGNING_SECRET =
  envSigningSecret.length >= 16
    ? envSigningSecret
    : crypto.createHmac('sha256', SESSION_SECRET).update('alpan-vip-code-v2').digest('hex');

// Ambiguity-free alphabet (excludes 0, O, 1, I, L)
const SAFE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const SHORT_ID_REGEX = /^[A-HJ-NP-Z2-9]{6}$/;
const LEGACY_ALP_ID_REGEX = /^ALP-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const ANY_USER_ID_REGEX = /^(ALP-[A-Z0-9]{4}-[A-Z0-9]{4}|[A-HJ-NP-Z2-9]{6})$/;
const VIP_HMAC_REGEX = /^VIP-([A-Z0-9]{4})-([A-F0-9]{8}|[A-F0-9]{12})$/;

interface ClaimedSecret {
  salt: string;
  hashHex: string;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

interface SessionPayload {
  sub: 'admin';
  jti: string;
  exp: number;
}

export interface ProfileRecord {
  userId: string;
  paidReferrals: number;
  vipUnlocked: boolean;
  vipUrl?: string;
  referredBy?: string;
  createdAt: number;
  updatedAt: number;
}

export interface IssuedCodeEntry {
  codeId: string;
  code: string;
  codePreview: string;
  targetUserId: string;
  vipUrl: string;
  status: 'active' | 'revoked';
  createdAt: number;
}

interface PersistedStore {
  claimedAdminHash: ClaimedSecret | null;
  runtimeVipSiteUrl: string;
  profiles: Record<string, ProfileRecord>;
  issuedCodes: Record<string, IssuedCodeEntry>;
}

const revokedTokenIds = new Set<string>();
const authRateMap = new Map<string, RateBucket>();

function loadStore(): PersistedStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedStore>;
      return {
        claimedAdminHash:
          parsed.claimedAdminHash &&
          typeof parsed.claimedAdminHash.salt === 'string' &&
          typeof parsed.claimedAdminHash.hashHex === 'string'
            ? parsed.claimedAdminHash
            : null,
        runtimeVipSiteUrl: typeof parsed.runtimeVipSiteUrl === 'string' ? parsed.runtimeVipSiteUrl : '',
        profiles:
          parsed.profiles && typeof parsed.profiles === 'object' ? parsed.profiles : {},
        issuedCodes:
          parsed.issuedCodes && typeof parsed.issuedCodes === 'object' ? parsed.issuedCodes : {},
      };
    }
  } catch {
    // Fallback to clean store if unreadable
  }
  return {
    claimedAdminHash: null,
    runtimeVipSiteUrl: '',
    profiles: {},
    issuedCodes: {},
  };
}

const store: PersistedStore = loadStore();
if (!store.runtimeVipSiteUrl) {
  store.runtimeVipSiteUrl = (process.env.VIP_SITE_URL || '').trim();
}

function saveStore(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch {
    // Non-fatal persistence fallback
  }
}

function randomSafeChars(len: number): string {
  const bytes = crypto.randomBytes(len * 2);
  let out = '';
  for (let i = 0; i < bytes.length && out.length < len; i++) {
    out += SAFE_ALPHABET[bytes[i] % SAFE_ALPHABET.length];
  }
  while (out.length < len) {
    out += SAFE_ALPHABET[crypto.randomInt(0, SAFE_ALPHABET.length)];
  }
  return out;
}

function generateUniqueShortId(): string {
  for (let attempt = 0; attempt < 64; attempt++) {
    const candidate = randomSafeChars(6);
    if (!store.profiles[candidate]) {
      return candidate;
    }
  }
  // Fallback retry loop with extra entropy draw
  let fallback = randomSafeChars(6);
  while (store.profiles[fallback]) {
    fallback = randomSafeChars(6);
  }
  return fallback;
}

function getEnvAdminCode(): string {
  return (process.env.ADMIN_ACCESS_CODE || '').trim();
}

function getSigningSecret(): string {
  if (envSigningSecret.length >= 16) return envSigningSecret;
  const envAdmin = getEnvAdminCode();
  if (envAdmin.length >= 4) {
    return crypto.createHash('sha256').update(`alpan-signing:${envAdmin}`).digest('hex');
  }
  return FALLBACK_SIGNING_SECRET;
}

function getEffectiveVipUrl(): string {
  return store.runtimeVipSiteUrl || (process.env.VIP_SITE_URL || '').trim() || 'https://t.me/aitral';
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function timingSafeTextMatch(candidate: string, expected: string): boolean {
  const a = sha256Buffer(candidate);
  const b = sha256Buffer(expected);
  return crypto.timingSafeEqual(a, b);
}

function hashWithScrypt(secret: string, salt: string): Buffer {
  return crypto.scryptSync(secret, salt, 64);
}

function signVipHmac(userId: string, nonce: string, len = 12): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${userId}:${nonce}`, 'utf8')
    .digest('hex')
    .slice(0, len)
    .toUpperCase();
}

function generateSignedVipCode(userId: string): string {
  for (let attempt = 0; attempt < 32; attempt++) {
    const nonce = randomSafeChars(4);
    const sig = signVipHmac(userId, nonce, 12);
    const candidate = `VIP-${nonce}-${sig}`;
    if (!store.issuedCodes[candidate]) {
      return candidate;
    }
  }
  const nonce = randomSafeChars(4);
  return `VIP-${nonce}-${signVipHmac(userId, nonce, 12)}`;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function signSessionToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload: SessionPayload = {
    sub: 'admin',
    jti: crypto.randomUUID(),
    exp: expiresAt,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64, 'utf8')
    .digest('base64url');
  return {
    token: `${payloadB64}.${sigB64}`,
    expiresAt,
  };
}

function verifyBearerToken(rawAuthHeader: string | undefined): SessionPayload | null {
  if (!rawAuthHeader || typeof rawAuthHeader !== 'string') return null;
  if (!rawAuthHeader.startsWith('Bearer ')) return null;
  const token = rawAuthHeader.slice(7).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx >= token.length - 1) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64, 'utf8')
    .digest();

  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return null;
  }

  if (providedSig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(providedSig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as Partial<SessionPayload>;
    if (
      parsed.sub !== 'admin' ||
      typeof parsed.jti !== 'string' ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp)
    ) {
      return null;
    }
    if (parsed.exp <= Date.now()) return null;
    if (revokedTokenIds.has(parsed.jti)) return null;
    return parsed as SessionPayload;
  } catch {
    return null;
  }
}

function getClientKey(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const existing = authRateMap.get(key);
  if (!existing || existing.resetAt <= now) {
    return { allowed: true, retryAfterSec: 0 };
  }
  if (existing.count >= MAX_AUTH_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordFailedAttempt(key: string): void {
  const now = Date.now();
  const existing = authRateMap.get(key);
  if (!existing || existing.resetAt <= now) {
    authRateMap.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else {
    existing.count += 1;
  }
}

function clearRateLimit(key: string): void {
  authRateMap.delete(key);
}

function upsertProfileRecord(
  userId: string,
  patch: Partial<Pick<ProfileRecord, 'paidReferrals' | 'vipUnlocked' | 'vipUrl' | 'referredBy'>> = {}
): ProfileRecord {
  const now = Date.now();
  const existing = store.profiles[userId];
  const nextRefs =
    typeof patch.paidReferrals === 'number' && Number.isFinite(patch.paidReferrals)
      ? Math.max(0, Math.round(patch.paidReferrals))
      : existing?.paidReferrals ?? 0;

  const autoUnlock = nextRefs >= 3;
  const nextVipUnlocked =
    typeof patch.vipUnlocked === 'boolean'
      ? patch.vipUnlocked
      : Boolean(existing?.vipUnlocked) || autoUnlock;

  const nextProfile: ProfileRecord = {
    userId,
    paidReferrals: nextRefs,
    vipUnlocked: nextVipUnlocked,
    vipUrl: patch.vipUrl || existing?.vipUrl,
    referredBy:
      patch.referredBy && patch.referredBy !== userId
        ? patch.referredBy
        : existing?.referredBy,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  store.profiles[userId] = nextProfile;
  return nextProfile;
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=()');
    next();
  });

  app.use('/api', express.json({ limit: '16kb' }));
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/access/status', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.headers.authorization);
    const hasEnvAdmin = getEnvAdminCode().length > 0;
    const adminClaimRequired = !hasEnvAdmin && store.claimedAdminHash === null;
    res.json({
      authenticated: Boolean(session),
      adminClaimRequired,
      vipConfigured: Boolean(store.runtimeVipSiteUrl || (process.env.VIP_SITE_URL || '').trim()),
    });
  });

  // Register/preserve client 6-char profile ID and migrate any legacy ALP-XXXX-XXXX IDs
  app.post('/api/profile/register', (req: Request, res: Response) => {
    const rawCandidate = typeof req.body?.candidateId === 'string'
      ? req.body.candidateId.trim().toUpperCase()
      : '';
    const rawLegacyId = typeof req.body?.legacyId === 'string'
      ? req.body.legacyId.trim().toUpperCase()
      : '';
    const rawRef = typeof req.body?.referredBy === 'string'
      ? req.body.referredBy.trim().toUpperCase()
      : '';
    const cleanRef = ANY_USER_ID_REGEX.test(rawRef) ? rawRef : undefined;

    let assignedId: string;
    if (rawCandidate && SHORT_ID_REGEX.test(rawCandidate)) {
      assignedId = rawCandidate;
    } else {
      assignedId = generateUniqueShortId();
    }

    const legacySourceId =
      rawLegacyId && LEGACY_ALP_ID_REGEX.test(rawLegacyId)
        ? rawLegacyId
        : rawCandidate && LEGACY_ALP_ID_REGEX.test(rawCandidate)
        ? rawCandidate
        : null;

    let migratedPatch: Partial<Pick<ProfileRecord, 'paidReferrals' | 'vipUnlocked' | 'vipUrl' | 'referredBy'>> = {
      referredBy: cleanRef,
    };

    if (legacySourceId && store.profiles[legacySourceId]) {
      const legacy = store.profiles[legacySourceId];
      migratedPatch = {
        paidReferrals: Math.max(legacy.paidReferrals, store.profiles[assignedId]?.paidReferrals ?? 0),
        vipUnlocked: Boolean(legacy.vipUnlocked) || Boolean(store.profiles[assignedId]?.vipUnlocked),
        vipUrl: legacy.vipUrl || store.profiles[assignedId]?.vipUrl,
        referredBy: cleanRef || legacy.referredBy,
      };
      for (const entry of Object.values(store.issuedCodes)) {
        if (entry.targetUserId === legacySourceId) {
          entry.targetUserId = assignedId;
        }
      }
      delete store.profiles[legacySourceId];
    }

    const profile = upsertProfileRecord(assignedId, migratedPatch);
    saveStore();

    res.json({
      ok: true,
      userId: profile.userId,
      paidReferrals: profile.paidReferrals,
      vipUnlocked: profile.vipUnlocked || profile.paidReferrals >= 3,
      vipUrl:
        profile.vipUnlocked || profile.paidReferrals >= 3
          ? profile.vipUrl || getEffectiveVipUrl()
          : null,
    });
  });

  app.post('/api/profile/sync', (req: Request, res: Response) => {
    const rawId = typeof req.body?.userId === 'string' ? req.body.userId.trim().toUpperCase() : '';
    if (!SHORT_ID_REGEX.test(rawId)) {
      res.status(400).json({ error: 'Некорректный ID профиля.' });
      return;
    }
    const rawRef = typeof req.body?.referredBy === 'string'
      ? req.body.referredBy.trim().toUpperCase()
      : '';
    const cleanRef = ANY_USER_ID_REGEX.test(rawRef) ? rawRef : undefined;

    const existed = Boolean(store.profiles[rawId]);
    const profile = upsertProfileRecord(rawId, { referredBy: cleanRef });
    if (!existed || (cleanRef && !profile.referredBy)) {
      saveStore();
    }

    const unlocked = profile.vipUnlocked || profile.paidReferrals >= 3;
    res.json({
      ok: true,
      userId: profile.userId,
      paidReferrals: profile.paidReferrals,
      vipUnlocked: unlocked,
      vipUrl: unlocked ? profile.vipUrl || getEffectiveVipUrl() : null,
    });
  });

  app.post('/api/admin/claim', (req: Request, res: Response) => {
    const clientKey = `claim:${getClientKey(req)}`;
    const rate = checkRateLimit(clientKey);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Слишком много попыток. Повторите через ${rate.retryAfterSec} сек.`,
      });
      return;
    }

    if (getEnvAdminCode().length > 0 || store.claimedAdminHash !== null) {
      recordFailedAttempt(clientKey);
      res.status(409).json({
        error: 'Код администратора уже настроен. Используйте обычный вход.',
      });
      return;
    }

    const rawCode = req.body?.code;
    if (typeof rawCode !== 'string') {
      recordFailedAttempt(clientKey);
      res.status(400).json({ error: 'Введите корректный код администратора.' });
      return;
    }

    const trimmed = rawCode.trim();
    if (trimmed.length < 4 || trimmed.length > 128) {
      recordFailedAttempt(clientKey);
      res.status(400).json({ error: 'Код должен содержать от 4 до 128 символов.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const derivedHex = hashWithScrypt(trimmed, salt).toString('hex');
    store.claimedAdminHash = { salt, hashHex: derivedHex };
    saveStore();
    clearRateLimit(clientKey);

    const { token, expiresAt } = signSessionToken();
    res.json({
      ok: true,
      role: 'admin',
      token,
      expiresAt,
    });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const clientKey = `login:${getClientKey(req)}`;
    const rate = checkRateLimit(clientKey);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Слишком много неудачных попыток. Подождите ${rate.retryAfterSec} сек.`,
      });
      return;
    }

    const envCode = getEnvAdminCode();
    if (!envCode && !store.claimedAdminHash) {
      res.status(409).json({
        error: 'Код администратора ещё не задан. Задайте его в форме первичной настройки.',
        adminClaimRequired: true,
      });
      return;
    }

    const rawCode = req.body?.code;
    if (typeof rawCode !== 'string') {
      recordFailedAttempt(clientKey);
      res.status(400).json({ error: 'Введите код администратора.' });
      return;
    }

    const candidate = rawCode.trim();
    if (candidate.length === 0 || candidate.length > 128) {
      recordFailedAttempt(clientKey);
      res.status(401).json({ error: 'Неверный код администратора.' });
      return;
    }

    let valid = false;
    if (envCode) {
      valid = timingSafeTextMatch(candidate, envCode);
    } else if (store.claimedAdminHash) {
      const candidateHash = hashWithScrypt(candidate, store.claimedAdminHash.salt);
      const storedHash = Buffer.from(store.claimedAdminHash.hashHex, 'hex');
      valid =
        candidateHash.length === storedHash.length &&
        crypto.timingSafeEqual(candidateHash, storedHash);
    }

    if (!valid) {
      recordFailedAttempt(clientKey);
      res.status(401).json({ error: 'Неверный код администратора.' });
      return;
    }

    clearRateLimit(clientKey);
    const { token, expiresAt } = signSessionToken();
    res.json({
      ok: true,
      role: 'admin',
      token,
      expiresAt,
    });
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.headers.authorization);
    if (session) {
      revokedTokenIds.add(session.jti);
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/vip-config', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.headers.authorization);
    if (!session) {
      res.status(401).json({ error: 'Требуется авторизация администратора.' });
      return;
    }
    const recentCodes = Object.values(store.issuedCodes)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 30);
    res.json({
      vipSiteUrl: getEffectiveVipUrl(),
      recentCodes,
    });
  });

  app.post('/api/admin/vip-config', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.headers.authorization);
    if (!session) {
      res.status(401).json({ error: 'Требуется авторизация администратора.' });
      return;
    }

    const rawUrl = req.body?.vipSiteUrl;
    if (typeof rawUrl !== 'string') {
      res.status(400).json({ error: 'Укажите ссылку на закрытый сайт.' });
      return;
    }
    const cleanUrl = rawUrl.trim();
    if (cleanUrl.length > 0 && (!isValidHttpUrl(cleanUrl) || cleanUrl.length > 256)) {
      res.status(400).json({ error: 'Ссылка должна начинаться с https:// или http:// (до 256 символов).' });
      return;
    }
    store.runtimeVipSiteUrl = cleanUrl;
    saveStore();
    res.json({ ok: true, vipSiteUrl: getEffectiveVipUrl() });
  });

  app.get('/api/admin/profiles', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.headers.authorization);
    if (!session) {
      res.status(401).json({ error: 'Требуется авторизация администратора.' });
      return;
    }
    const profiles = Object.values(store.profiles)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 200);
    const issuedCodes = Object.values(store.issuedCodes)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 60);
    res.json({ profiles, issuedCodes });
  });

  app.post('/api/admin/profile-update', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.headers.authorization);
    if (!session) {
      res.status(401).json({ error: 'Требуется авторизация администратора.' });
      return;
    }
    const rawTarget = typeof req.body?.targetUserId === 'string'
      ? req.body.targetUserId.trim().toUpperCase()
      : '';
    if (!ANY_USER_ID_REGEX.test(rawTarget)) {
      res.status(400).json({ error: 'Некорректный ID пользователя. Пример: K7M2QX' });
      return;
    }

    const existing = store.profiles[rawTarget];
    let nextRefs = existing?.paidReferrals ?? 0;
    if (typeof req.body?.paidReferrals === 'number' && Number.isFinite(req.body.paidReferrals)) {
      nextRefs = Math.max(0, Math.round(req.body.paidReferrals));
    } else if (typeof req.body?.deltaReferrals === 'number' && Number.isFinite(req.body.deltaReferrals)) {
      nextRefs = Math.max(0, nextRefs + Math.round(req.body.deltaReferrals));
    }

    const nextVipUnlocked =
      typeof req.body?.vipUnlocked === 'boolean'
        ? req.body.vipUnlocked
        : Boolean(existing?.vipUnlocked) || nextRefs >= 3;

    const profile = upsertProfileRecord(rawTarget, {
      paidReferrals: nextRefs,
      vipUnlocked: nextVipUnlocked,
    });
    saveStore();

    res.json({ ok: true, profile });
  });

  app.post('/api/admin/code-status', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.headers.authorization);
    if (!session) {
      res.status(401).json({ error: 'Требуется авторизация администратора.' });
      return;
    }
    const codeId = typeof req.body?.codeId === 'string' ? req.body.codeId.trim() : '';
    const status = req.body?.status === 'revoked' ? 'revoked' : 'active';
    const found = Object.values(store.issuedCodes).find((item) => item.codeId === codeId);
    if (!found) {
      res.status(404).json({ error: 'Код не найден.' });
      return;
    }
    found.status = status;
    saveStore();
    res.json({ ok: true, entry: found });
  });

  app.post('/api/admin/issue-code', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.headers.authorization);
    if (!session) {
      res.status(401).json({ error: 'Требуется авторизация администратора.' });
      return;
    }

    const rawTargetId = req.body?.targetUserId;
    if (typeof rawTargetId !== 'string') {
      res.status(400).json({ error: 'Укажите ID пользователя (например K7M2QX).' });
      return;
    }

    const targetUserId = rawTargetId.trim().toUpperCase();
    if (!ANY_USER_ID_REGEX.test(targetUserId)) {
      res.status(400).json({ error: 'Неверный формат ID. Пример: K7M2QX' });
      return;
    }

    const rawVipUrl = typeof req.body?.vipUrl === 'string' ? req.body.vipUrl.trim() : '';
    const vipUrl =
      rawVipUrl.length > 0 && isValidHttpUrl(rawVipUrl)
        ? rawVipUrl.slice(0, 256)
        : getEffectiveVipUrl();

    // Deterministic HMAC-signed personal code bound strictly to targetUserId (VIP-XXXX-XXXXXXXXXXXX)
    const code = generateSignedVipCode(targetUserId);
    const codeId = `${targetUserId}_${crypto.randomBytes(4).toString('hex')}`;

    const entry: IssuedCodeEntry = {
      codeId,
      code,
      codePreview: code,
      targetUserId,
      vipUrl,
      status: 'active',
      createdAt: Date.now(),
    };
    store.issuedCodes[code] = entry;
    upsertProfileRecord(targetUserId, { vipUnlocked: true, vipUrl });
    saveStore();

    let directLaunchUrl = vipUrl;
    try {
      const parsed = new URL(vipUrl);
      if (parsed.hostname !== 't.me' && !parsed.hostname.endsWith('.t.me')) {
        parsed.searchParams.set('uid', targetUserId);
        parsed.searchParams.set('code', code);
        directLaunchUrl = parsed.toString();
      }
    } catch {
      // Keep original vipUrl
    }

    const telegramMessage = [
      `Готово! Твой личный доступ к закрытому сайту с премиум-СГУ (ING 06, CHE K13, DAG 05 и библиотекой звуков) открыт.`,
      ``,
      `Твой ID: ${targetUserId}`,
      `Персональный код (подходит только к твоему ID): ${code}`,
      `Ссылка на закрытый сайт: ${directLaunchUrl}`,
      ``,
      `Введи этот код в разделе «Настройки» на основном сайте или сразу переходи по ссылке.`,
    ].join('\n');

    res.json({
      ok: true,
      codeId,
      code,
      targetUserId,
      vipUrl: directLaunchUrl,
      telegramMessage,
    });
  });

  app.use('/api/profile/verify-code', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    next();
  });

  app.options('/api/profile/verify-code', (_req: Request, res: Response) => {
    res.status(204).end();
  });

  app.post('/api/profile/verify-code', (req: Request, res: Response) => {
    const clientKey = `verify:${getClientKey(req)}`;
    const rate = checkRateLimit(clientKey);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Слишком много попыток. Подождите ${rate.retryAfterSec} сек.`,
      });
      return;
    }

    const rawUserId = req.body?.userId;
    const rawCode = req.body?.code;

    if (typeof rawUserId !== 'string' || !SHORT_ID_REGEX.test(rawUserId.trim().toUpperCase())) {
      recordFailedAttempt(clientKey);
      res.status(400).json({ error: 'Некорректный 6-значный ID профиля.' });
      return;
    }

    if (typeof rawCode !== 'string' || rawCode.trim().length < 6 || rawCode.length > 64) {
      recordFailedAttempt(clientKey);
      res.status(400).json({ error: 'Введи персональный код целиком (например VIP-XXXX-XXXXXXXXXXXX).' });
      return;
    }

    const userId = rawUserId.trim().toUpperCase();
    const candidateCode = rawCode.trim().toUpperCase();

    const storedEntry = store.issuedCodes[candidateCode];
    let valid = false;
    let resolvedVipUrl = getEffectiveVipUrl();

    if (storedEntry) {
      if (storedEntry.status !== 'revoked' && timingSafeTextMatch(storedEntry.targetUserId, userId)) {
        valid = true;
        resolvedVipUrl = storedEntry.vipUrl || resolvedVipUrl;
      }
    } else {
      // Cross-site verification via shared CODE_SIGNING_SECRET HMAC (supports 12-hex & legacy 8-hex)
      const hmacMatch = VIP_HMAC_REGEX.exec(candidateCode);
      if (hmacMatch) {
        const [, nonce, providedSig] = hmacMatch;
        const expectedSig = signVipHmac(userId, nonce, providedSig.length);
        if (timingSafeTextMatch(providedSig, expectedSig)) {
          valid = true;
        }
      }
    }

    if (!valid) {
      recordFailedAttempt(clientKey);
      res.status(401).json({
        error: 'Код не подходит к твоему ID или отозван.',
      });
      return;
    }

    clearRateLimit(clientKey);
    upsertProfileRecord(userId, { vipUnlocked: true, vipUrl: resolvedVipUrl });
    saveStore();

    res.json({
      ok: true,
      vipUnlocked: true,
      userId,
      vipUrl: resolvedVipUrl,
    });
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Never expose legacy standalone HTML bundle if present on disk
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/alpan-siren-7007-single.html') {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }
    next();
  });

  const isTsxRuntime = process.execArgv.some((arg) => arg.includes('tsx'));
  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    (!isTsxRuntime &&
      process.env.npm_lifecycle_event !== 'dev' &&
      process.env.NODE_ENV !== 'development' &&
      fs.existsSync(distIndex));

  if (isProduction) {
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(distIndex);
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    res.status(status).json({ error: 'Ошибка сервера' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
