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
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_AUTH_ATTEMPTS = 10;

const DATA_DIR = path.resolve(__dirname, '.data');
const STORE_PATH = path.join(DATA_DIR, 'alpan-store.json');

const envSigningSecret = (process.env.CODE_SIGNING_SECRET || '').trim();
const FALLBACK_SIGNING_SECRET =
  envSigningSecret.length >= 16
    ? envSigningSecret
    : crypto.randomBytes(32).toString('hex');

// Ambiguity-free alphabet (excludes 0, O, 1, I, L)
const SAFE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const SHORT_ID_REGEX = /^[A-HJ-NP-Z2-9]{6}$/;
const LEGACY_ALP_ID_REGEX = /^ALP-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const ANY_USER_ID_REGEX = /^(ALP-[A-Z0-9]{4}-[A-Z0-9]{4}|[A-HJ-NP-Z2-9]{6})$/;
const VIP_HMAC_REGEX = /^VIP-([A-Z0-9]{4})-([A-F0-9]{8}|[A-F0-9]{12})$/;

interface RateBucket {
  count: number;
  resetAt: number;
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
  runtimeVipSiteUrl: string;
  profiles: Record<string, ProfileRecord>;
  issuedCodes: Record<string, IssuedCodeEntry>;
}

const verifyRateMap = new Map<string, RateBucket>();

function loadStore(): PersistedStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedStore>;
      return {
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
  let fallback = randomSafeChars(6);
  while (store.profiles[fallback]) {
    fallback = randomSafeChars(6);
  }
  return fallback;
}

function getSigningSecret(): string {
  return envSigningSecret.length >= 16 ? envSigningSecret : FALLBACK_SIGNING_SECRET;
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

function signVipHmac(userId: string, nonce: string, len = 12): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${userId}:${nonce}`, 'utf8')
    .digest('hex')
    .slice(0, len)
    .toUpperCase();
}

function getClientKey(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const existing = verifyRateMap.get(key);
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
  const existing = verifyRateMap.get(key);
  if (!existing || existing.resetAt <= now) {
    verifyRateMap.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else {
    existing.count += 1;
  }
}

function clearRateLimit(key: string): void {
  verifyRateMap.delete(key);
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
