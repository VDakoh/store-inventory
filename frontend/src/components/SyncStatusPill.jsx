import { CheckCircle2, CloudOff, RefreshCw, UploadCloud } from 'lucide-react';
import { useSyncStatus } from '../services/syncEngine';

export default function SyncStatusPill() {
  const { status, pendingCount, triggerSync } = useSyncStatus();

  let toneClass = 'sync-pill-synced';
  let label = 'Synced';
  let icon = <CheckCircle2 size={15} />;

  if (status === 'syncing') {
    toneClass = 'sync-pill-syncing';
    label = 'Syncing';
    icon = <RefreshCw size={15} className="sync-spin" />;
  } else if (status === 'offline') {
    toneClass = pendingCount > 0 ? 'sync-pill-pending' : 'sync-pill-offline';
    label = pendingCount > 0 ? `Offline (${pendingCount})` : 'Offline';
    icon = <CloudOff size={15} />;
  } else if (pendingCount > 0) {
    toneClass = 'sync-pill-pending';
    label = `Pending (${pendingCount})`;
    icon = <UploadCloud size={15} />;
  } else if (status === 'error') {
    toneClass = 'sync-pill-error';
    label = 'Retry Sync';
    icon = <RefreshCw size={15} />;
  }

  return (
    <button
      type="button"
      className={`sync-pill ${toneClass}`}
      onClick={triggerSync}
      title="Tap to sync now"
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}