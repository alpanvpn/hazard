import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { clearAdminToken, getAdminToken, getAuthHeaders } from './lib/authMemory';
import { testConnection } from './lib/firebase';

const ProtectedWorkspace = React.lazy(() => import('./ProtectedWorkspace'));

interface AccessStatus {
  authenticated: boolean;
  adminClaimRequired: boolean;
  vipConfigured: boolean;
}

export default function App() {
  const [status, setStatus] = useState<AccessStatus>({
    authenticated: Boolean(getAdminToken()),
    adminClaimRequired: false,
    vipConfigured: false,
  });
  const [sessionNonce, setSessionNonce] = useState(0);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/access/status', {
        cache: 'no-store',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return;
      const data = (await res.json()) as AccessStatus;
      setStatus(data);
    } catch {
      // Keep app open even if server status probe is momentarily unavailable
    }
  }, []);

  useEffect(() => {
    void testConnection();
    void refreshStatus();
  }, [refreshStatus, sessionNonce]);

  const handleAdminAuthSuccess = useCallback(() => {
    setSessionNonce((n) => n + 1);
  }, []);

  const handleAdminLogout = useCallback(async () => {
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          ...getAuthHeaders(),
        },
      });
    } catch {
      // Clear local session regardless of network response
    }
    clearAdminToken();
    setSessionNonce((n) => n + 1);
  }, []);

  return (
    <ErrorBoundary>
      <Suspense
        fallback={
          <div className="min-h-dvh w-full flex items-center justify-center bg-[#06070c] text-white/60 text-xs">
            Загрузка пульта...
          </div>
        }
      >
        <ProtectedWorkspace
          isAdmin={status.authenticated}
          adminClaimRequired={status.adminClaimRequired}
          onAdminAuthSuccess={handleAdminAuthSuccess}
          onAdminLogout={() => void handleAdminLogout()}
        />
      </Suspense>
    </ErrorBoundary>
  );
}
