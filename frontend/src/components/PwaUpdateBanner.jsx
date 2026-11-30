import { useEffect, useRef } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

export default function PwaUpdateBanner() {
  const intervalRef = useRef(null);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      clearInterval(intervalRef.current);
      intervalRef.current = setInterval(() => {
        if (navigator.onLine && document.visibilityState === 'visible') {
          registration.update().catch(() => {});
        }
      }, UPDATE_CHECK_INTERVAL_MS);
    },
  });

  useEffect(() => {
    return () => {
      clearInterval(intervalRef.current);
    };
  }, []);

  if (!needRefresh) {
    return null;
  }

  return (
    <div className="pwa-toast" role="status" aria-live="polite">
      <div className="pwa-toast-content">
        <div className="pwa-toast-icon" aria-hidden="true">
          <RefreshCw size={17} />
        </div>
        <div className="pwa-toast-text">
          <p className="pwa-toast-title">App update ready</p>
          <p className="pwa-toast-sub">Tap to refresh when you finish editing.</p>
        </div>
      </div>

      <div className="pwa-toast-actions">
        <button
          type="button"
          className="pwa-toast-refresh"
          onClick={() => updateServiceWorker(true)}
        >
          Refresh
        </button>
        <button
          type="button"
          className="pwa-toast-dismiss"
          onClick={() => setNeedRefresh(false)}
          aria-label="Dismiss update notice"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}