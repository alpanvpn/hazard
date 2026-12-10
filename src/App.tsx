import React, { Suspense, useEffect } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { testConnection } from './lib/firebase';

const ProtectedWorkspace = React.lazy(() => import('./ProtectedWorkspace'));

export default function App() {
  useEffect(() => {
    void testConnection();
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
        <ProtectedWorkspace />
      </Suspense>
    </ErrorBoundary>
  );
}
