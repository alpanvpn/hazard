import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { X } from 'lucide-react';
import { getAuthHeaders, setAdminToken } from '../lib/authMemory';
import {
  fetchAdminVipConfigFromFirestore,
  isFirebaseAdminUser,
  signInWithGoogle,
  signOutFirebase,
  subscribeFirebaseAuth,
  syncAdminVipConfigToFirestore,
  syncIssuedCodeToFirestore,
  syncProfileToFirestore,
} from '../lib/firebase';
import { isValidUserId } from '../lib/userProfile';

interface AdminPanelModalProps {
  open: boolean;
  onClose: () => void;
  isAdmin: boolean;
  adminClaimRequired: boolean;
  onAdminAuthSuccess: () => void;
  onAdminLogout: () => void;
  currentUserId: string;
  currentVipUrl: string | null;
  onLocalVipUrlUpdated: (vipUrl: string) => void;
}

interface GeneratedCodeResult {
  codeId: string;
  code: string;
  targetUserId: string;
  vipUrl: string;
  telegramMessage: string;
}

interface ServerProfileRecord {
  userId: string;
  paidReferrals: number;
  vipUnlocked: boolean;
  vipUrl?: string;
  referredBy?: string;
  createdAt: number;
  updatedAt: number;
}

interface ServerIssuedCodeRecord {
  codeId: string;
  codePreview: string;
  targetUserId: string;
  vipUrl: string;
  status: 'active' | 'revoked';
  createdAt: number;
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  open,
  onClose,
  isAdmin,
  adminClaimRequired,
  onAdminAuthSuccess,
  onAdminLogout,
  currentUserId,
  currentVipUrl,
  onLocalVipUrlUpdated,
}) => {
  const [adminCodeInput, setAdminCodeInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [vipSiteUrlInput, setVipSiteUrlInput] = useState(currentVipUrl || '');
  const [vipSaveMsg, setVipSaveMsg] = useState('');
  const [vipSaving, setVipSaving] = useState(false);

  const [targetUserIdInput, setTargetUserIdInput] = useState('');
  const [issueBusy, setIssueBusy] = useState(false);
  const [issueError, setIssueError] = useState('');
  const [generated, setGenerated] = useState<GeneratedCodeResult | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedDm, setCopiedDm] = useState(false);

  const [profiles, setProfiles] = useState<ServerProfileRecord[]>([]);
  const [issuedCodes, setIssuedCodes] = useState<ServerIssuedCodeRecord[]>([]);
  const [listError, setListError] = useState('');
  const [loadingList, setLoadingList] = useState(false);
  const [manualProfileId, setManualProfileId] = useState('');
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [fbStatusMsg, setFbStatusMsg] = useState('');

  useEffect(() => {
    return subscribeFirebaseAuth((user) => {
      setFbUser(user);
    });
  }, []);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingList(true);
    setListError('');
    try {
      const [cfgRes, profRes] = await Promise.all([
        fetch('/api/admin/vip-config', {
          cache: 'no-store',
          headers: getAuthHeaders(),
        }),
        fetch('/api/admin/profiles', {
          cache: 'no-store',
          headers: getAuthHeaders(),
        }),
      ]);

      if (cfgRes.ok) {
        const data = (await cfgRes.json()) as { vipSiteUrl?: string };
        if (data.vipSiteUrl) {
          setVipSiteUrlInput(data.vipSiteUrl);
          onLocalVipUrlUpdated(data.vipSiteUrl);
        } else if (isFirebaseAdminUser(fbUser)) {
          const cloudUrl = await fetchAdminVipConfigFromFirestore().catch(() => null);
          if (cloudUrl) {
            setVipSiteUrlInput(cloudUrl);
            onLocalVipUrlUpdated(cloudUrl);
          }
        }
      }
      if (profRes.ok) {
        const data = (await profRes.json()) as {
          profiles?: ServerProfileRecord[];
          issuedCodes?: ServerIssuedCodeRecord[];
        };
        setProfiles(Array.isArray(data.profiles) ? data.profiles : []);
        setIssuedCodes(Array.isArray(data.issuedCodes) ? data.issuedCodes : []);
      }
    } catch {
      setListError('Не удалось загрузить данные с сервера.');
    } finally {
      setLoadingList(false);
    }
  }, [fbUser, isAdmin, onLocalVipUrlUpdated]);

  useEffect(() => {
    if (open && isAdmin) {
      void loadAdminData();
    }
  }, [open, isAdmin, loadAdminData]);

  if (!open) return null;

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = adminCodeInput.trim();
    if (cleaned.length < 4) {
      setAuthError('Введите кодовое слово (минимум 4 символа).');
      return;
    }
    setAuthBusy(true);
    setAuthError('');
    try {
      const endpoint = adminClaimRequired ? '/api/admin/claim' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ code: cleaned }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        error?: string;
      };
      if (res.ok && data.ok && data.token) {
        setAdminToken(data.token);
        setAdminCodeInput('');
        onAdminAuthSuccess();
      } else {
        setAuthError(data.error || 'Неверное кодовое слово администратора.');
      }
    } catch {
      setAuthError('Ошибка связи с сервером.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveVipUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setVipSaving(true);
    setVipSaveMsg('');
    try {
      const cleanUrl = vipSiteUrlInput.trim();
      const res = await fetch('/api/admin/vip-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ vipSiteUrl: cleanUrl }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        vipSiteUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setVipSaveMsg(data.error || 'Ошибка сохранения ссылки.');
        return;
      }
      const effectiveUrl = data.vipSiteUrl || cleanUrl;
      onLocalVipUrlUpdated(effectiveUrl);
      if (isFirebaseAdminUser(fbUser)) {
        await syncAdminVipConfigToFirestore(effectiveUrl);
      }
      setVipSaveMsg('Ссылка сохранена.');
    } catch {
      setVipSaveMsg('Не удалось сохранить ссылку.');
    } finally {
      setVipSaving(false);
    }
  };

  const handleGenerateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = targetUserIdInput.trim().toUpperCase();
    if (!isValidUserId(targetId)) {
      setIssueError('Укажи корректный ID (например K7M2QX).');
      return;
    }
    setIssueBusy(true);
    setIssueError('');
    try {
      const res = await fetch('/api/admin/issue-code', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          targetUserId: targetId,
          vipUrl: vipSiteUrlInput.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<GeneratedCodeResult> & {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.code || !data.codeId) {
        setIssueError(data.error || 'Не удалось создать код.');
        return;
      }
      const result: GeneratedCodeResult = {
        codeId: data.codeId,
        code: data.code,
        targetUserId: data.targetUserId || targetId,
        vipUrl: data.vipUrl || vipSiteUrlInput.trim() || 'https://t.me/aitral',
        telegramMessage: data.telegramMessage || '',
      };
      setGenerated(result);
      if (isFirebaseAdminUser(fbUser)) {
        await Promise.all([
          syncIssuedCodeToFirestore({
            codeId: result.codeId,
            targetUserId: result.targetUserId,
            codePreview: result.code,
            vipUrl: result.vipUrl,
            status: 'active',
          }),
          syncProfileToFirestore({
            userId: result.targetUserId,
            paidReferrals:
              profiles.find((p) => p.userId === result.targetUserId)?.paidReferrals ?? 0,
            vipUnlocked: true,
            vipUrl: result.vipUrl,
          }),
        ]);
      }
      void loadAdminData();
    } catch {
      setIssueError('Ошибка соединения с сервером.');
    } finally {
      setIssueBusy(false);
    }
  };

  const handleBumpReferral = async (profile: ServerProfileRecord, delta: number) => {
    try {
      const res = await fetch('/api/admin/profile-update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          targetUserId: profile.userId,
          deltaReferrals: delta,
        }),
      });
      if (res.ok) {
        const updated = (await res.json().catch(() => ({}))) as { profile?: ServerProfileRecord };
        if (updated.profile && isFirebaseAdminUser(fbUser)) {
          await syncProfileToFirestore(updated.profile);
        }
        await loadAdminData();
      }
    } catch {
      setListError('Ошибка обновления профиля.');
    }
  };

  const handleToggleVip = async (profile: ServerProfileRecord) => {
    try {
      const res = await fetch('/api/admin/profile-update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          targetUserId: profile.userId,
          vipUnlocked: !profile.vipUnlocked,
        }),
      });
      if (res.ok) {
        const updated = (await res.json().catch(() => ({}))) as { profile?: ServerProfileRecord };
        if (updated.profile && isFirebaseAdminUser(fbUser)) {
          await syncProfileToFirestore(updated.profile);
        }
        await loadAdminData();
      }
    } catch {
      setListError('Ошибка обновления VIP.');
    }
  };

  const handleAddManualProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = manualProfileId.trim().toUpperCase();
    if (!isValidUserId(cleanId)) {
      setListError('Некорректный ID. Пример: K7M2QX');
      return;
    }
    try {
      const res = await fetch('/api/admin/profile-update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          targetUserId: cleanId,
          deltaReferrals: 1,
        }),
      });
      if (res.ok) {
        const updated = (await res.json().catch(() => ({}))) as { profile?: ServerProfileRecord };
        if (updated.profile && isFirebaseAdminUser(fbUser)) {
          await syncProfileToFirestore(updated.profile);
        }
        setManualProfileId('');
        setListError('');
        await loadAdminData();
      }
    } catch {
      setListError('Не удалось добавить профиль.');
    }
  };

  const handleToggleCodeStatus = async (item: ServerIssuedCodeRecord) => {
    try {
      const nextStatus = item.status === 'revoked' ? 'active' : 'revoked';
      const res = await fetch('/api/admin/code-status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          codeId: item.codeId,
          status: nextStatus,
        }),
      });
      if (res.ok) {
        if (isFirebaseAdminUser(fbUser)) {
          await syncIssuedCodeToFirestore({
            codeId: item.codeId,
            targetUserId: item.targetUserId,
            codePreview: item.codePreview,
            vipUrl: item.vipUrl,
            status: nextStatus,
          });
        }
        await loadAdminData();
      }
    } catch {
      setListError('Не удалось изменить статус кода.');
    }
  };

  const handleFirebaseCloudSync = async () => {
    setFbStatusMsg('');
    try {
      let activeUser = fbUser;
      if (!activeUser) {
        activeUser = await signInWithGoogle();
      }
      if (!isFirebaseAdminUser(activeUser)) {
        setFbStatusMsg('Войдите через Google-аккаунт владельца (i8397571@gmail.com).');
        return;
      }
      if (vipSiteUrlInput.trim()) {
        await syncAdminVipConfigToFirestore(vipSiteUrlInput.trim());
      }
      await Promise.all([
        ...profiles.slice(0, 50).map((p) => syncProfileToFirestore(p)),
        ...issuedCodes.slice(0, 50).map((c) => syncIssuedCodeToFirestore(c)),
      ]);
      setFbStatusMsg('База синхронизирована с Firestore.');
    } catch {
      setFbStatusMsg('Не удалось подключить облачную базу.');
    }
  };

  const copyText = async (text: string, which: 'code' | 'dm') => {
    try {
      await navigator.clipboard?.writeText(text);
      if (which === 'code') {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 2000);
      } else {
        setCopiedDm(true);
        window.setTimeout(() => setCopiedDm(false), 2200);
      }
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="panel-surface w-full max-w-xl max-h-[90dvh] overflow-y-auto p-6 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id="admin-modal-title" className="font-display text-xl font-light text-white">
            Админ-панель
          </h2>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={onAdminLogout}
                className="btn-secondary !min-h-[36px] !px-3.5 text-xs"
              >
                Выйти
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть"
              className="w-9 h-9 rounded-full border border-white/15 bg-white/5 flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {!isAdmin ? (
          <form onSubmit={(e) => void handleAdminLogin(e)} className="space-y-4">
            <p className="text-[13.5px] text-[var(--dim)] leading-relaxed">
              {adminClaimRequired
                ? 'Первая настройка сервера: задай своё кодовое слово администратора.'
                : 'Введи кодовое слово администратора для управления кодами, ссылкой и базой пользователей.'}
            </p>
            <input
              type="password"
              value={adminCodeInput}
              onChange={(e) => {
                setAdminCodeInput(e.target.value);
                if (authError) setAuthError('');
              }}
              placeholder="Кодовое слово"
              aria-label="Кодовое слово администратора"
              autoComplete="current-password"
              className="glass-input"
            />
            {authError && <p className="text-xs text-[var(--acc)]">{authError}</p>}
            <button
              type="submit"
              disabled={authBusy}
              className="btn-primary w-full disabled:opacity-50"
            >
              <span>{authBusy ? 'Проверка...' : adminClaimRequired ? 'Сохранить и войти' : 'Войти'}</span>
              <span aria-hidden="true">↗</span>
            </button>
          </form>
        ) : (
          <div className="space-y-6">
            {/* Firebase Firestore Cloud Backup/Sync */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="min-w-0">
                <p className="font-medium text-white m-0">Облачная база Firestore</p>
                <p className="text-[11px] text-[var(--dim)] m-0 truncate">
                  {isFirebaseAdminUser(fbUser)
                    ? `Подключено: ${fbUser?.email}`
                    : 'Войдите через Google для резервной синхронизации'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleFirebaseCloudSync()}
                  className="btn-secondary !min-h-[34px] !px-3 text-xs"
                >
                  {isFirebaseAdminUser(fbUser) ? 'Синхронизировать' : 'Подключить Google'}
                </button>
                {fbUser && (
                  <button
                    type="button"
                    onClick={() => void signOutFirebase()}
                    className="btn-secondary !min-h-[34px] !px-3 text-xs"
                  >
                    Выход
                  </button>
                )}
              </div>
              {fbStatusMsg && <p className="w-full text-[11px] text-[var(--acc)] m-0">{fbStatusMsg}</p>}
            </div>

            {/* 1. Closed VIP Site URL Setting */}
            <form onSubmit={(e) => void handleSaveVipUrl(e)} className="space-y-2.5">
              <label htmlFor="vip-url-input" className="block text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">
                Ссылка на закрытый сайт
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  id="vip-url-input"
                  type="url"
                  value={vipSiteUrlInput}
                  onChange={(e) => setVipSiteUrlInput(e.target.value)}
                  placeholder="https://твой-закрытый-сайт.ru"
                  className="glass-input flex-1"
                />
                <button
                  type="submit"
                  disabled={vipSaving}
                  className="btn-secondary shrink-0"
                >
                  {vipSaving ? 'Сохраняю...' : 'Сохранить'}
                </button>
              </div>
              {vipSaveMsg && <p className="text-xs text-[var(--acc)]">{vipSaveMsg}</p>}
            </form>

            {/* 2. Issue Random Personal Code Bound to User ID */}
            <form onSubmit={(e) => void handleGenerateCode(e)} className="space-y-3 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">
                  Выдать личный код по ID
                </span>
                <button
                  type="button"
                  onClick={() => setTargetUserIdInput(currentUserId)}
                  className="text-xs text-[var(--acc)] hover:underline cursor-pointer"
                >
                  Вставить мой ID
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={targetUserIdInput}
                  onChange={(e) => {
                    setTargetUserIdInput(e.target.value.toUpperCase());
                    if (issueError) setIssueError('');
                  }}
                  placeholder="K7M2QX"
                  aria-label="ID пользователя"
                  className="glass-input mono-nums flex-1"
                />
                <button
                  type="submit"
                  disabled={issueBusy}
                  className="btn-primary shrink-0"
                >
                  <span>{issueBusy ? 'Создаю...' : 'Создать код'}</span>
                  <span aria-hidden="true">↗</span>
                </button>
              </div>

              {issueError && <p className="text-xs text-[var(--acc)]">{issueError}</p>}

              {generated && (
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--dim)]">
                      Код для <span className="mono-nums font-medium text-white">{generated.targetUserId}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText(generated.code, 'code')}
                      className="btn-secondary !min-h-[32px] !px-3 text-xs"
                    >
                      {copiedCode ? 'Скопировано' : 'Копировать код'}
                    </button>
                  </div>
                  <p className="mono-nums text-base font-light text-[var(--acc)] tracking-wider select-all">
                    {generated.code}
                  </p>
                  <button
                    type="button"
                    onClick={() => void copyText(generated.telegramMessage, 'dm')}
                    className="btn-secondary w-full !min-h-[38px]"
                  >
                    {copiedDm ? 'Текст для ЛС скопирован' : 'Скопировать готовый ответ для Telegram'}
                  </button>
                </div>
              )}
            </form>

            {/* 3. Server-Persisted Profiles & Referral Counter */}
            <div className="space-y-3 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)] m-0">
                  Пользователи и друзья ({profiles.length})
                </h3>
                <button
                  type="button"
                  onClick={() => void loadAdminData()}
                  className="text-xs text-[var(--acc)] hover:underline cursor-pointer"
                >
                  {loadingList ? 'Загрузка...' : 'Обновить'}
                </button>
              </div>

              <form onSubmit={(e) => void handleAddManualProfile(e)} className="flex gap-2">
                <input
                  type="text"
                  value={manualProfileId}
                  onChange={(e) => setManualProfileId(e.target.value.toUpperCase())}
                  placeholder="Добавить ID (K7M2QX)"
                  className="glass-input mono-nums flex-1 !min-h-[38px] text-xs"
                />
                <button
                  type="submit"
                  className="btn-secondary !min-h-[38px] !px-3.5 text-xs shrink-0"
                >
                  +1 друг
                </button>
              </form>

              {listError && <p className="text-xs text-[var(--acc)]">{listError}</p>}

              {profiles.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">
                  Пока нет записей. Профили появляются при открытии сайта пользователями.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {profiles.map((p) => (
                    <div
                      key={p.userId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.025] px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="mono-nums font-medium text-white">{p.userId}</span>
                        <span className="ml-2.5 text-[var(--dim)]">
                          {p.paidReferrals} из 3 · {p.vipUnlocked ? 'Премиум' : 'Базовый'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleBumpReferral(p, 1)}
                          className="btn-secondary !min-h-[30px] !px-2.5 text-[11px]"
                        >
                          +1 друг
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleVip(p)}
                          className="btn-secondary !min-h-[30px] !px-2.5 text-[11px]"
                        >
                          {p.vipUnlocked ? 'Снять VIP' : 'Открыть VIP'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setTargetUserIdInput(p.userId)}
                          className="btn-secondary !min-h-[30px] !px-2.5 text-[11px] text-[var(--acc)]"
                        >
                          Код
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {issuedCodes.length > 0 && (
                <div className="pt-3 border-t border-white/10 space-y-2">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">
                    Выданные коды ({issuedCodes.length})
                  </p>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                    {issuedCodes.map((item) => (
                      <div
                        key={item.codeId}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px]"
                      >
                        <div className="min-w-0 truncate">
                          <span className="mono-nums font-medium text-[var(--acc)]">{item.codePreview}</span>
                          <span className="mx-1.5 text-[var(--muted)]">→</span>
                          <span className="mono-nums text-white/80">{item.targetUserId}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleToggleCodeStatus(item)}
                          className="btn-secondary !min-h-[26px] !px-2.5 text-[10.5px] shrink-0"
                        >
                          {item.status === 'revoked' ? 'Отозван' : 'Активен'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
