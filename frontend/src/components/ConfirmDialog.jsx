import { AlertTriangle } from 'lucide-react';

export default function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Discard Changes',
  cancelLabel = 'Keep Editing',
  onConfirm,
  onCancel,
}) {
  return (
    <div
      className="confirm-backdrop"
      onClick={(e) => {
        e.stopPropagation();
        onCancel();
      }}
    >
      <div
        className="confirm-card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="confirm-icon-wrap" aria-hidden="true">
          <AlertTriangle size={22} />
        </div>
        <h3 id="confirm-dialog-title" className="confirm-title">
          {title}
        </h3>
        <p id="confirm-dialog-desc" className="confirm-message">
          {message}
        </p>
        <div className="confirm-actions">
          <button
            type="button"
            className="confirm-btn-keep"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className="confirm-btn-discard"
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}