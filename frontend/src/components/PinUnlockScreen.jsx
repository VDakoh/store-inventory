import { useCallback, useEffect, useState } from 'react';
import { Check, Delete } from 'lucide-react';
import { unlockStoreWithPin } from '../services/apiClient';

const PIN_LENGTH = 6;
const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export default function PinUnlockScreen() {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [shaking, setShaking] = useState(false);

  const submitPin = useCallback(async (candidatePin) => {
    if (candidatePin.length < 4 || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      await unlockStoreWithPin(candidatePin);
    } catch (err) {
      setError(err.message || 'Incorrect PIN. Please try again.');
      setPin('');
      setShaking(true);
      setTimeout(() => setShaking(false), 380);
    } finally {
      setSubmitting(false);
    }
  }, [submitting]);

  const appendDigit = useCallback((digit) => {
    if (submitting) return;
    setError('');
    setPin((prev) => {
      if (prev.length >= PIN_LENGTH) return prev;
      const next = prev + digit;
      if (next.length === PIN_LENGTH) {
        submitPin(next);
      }
      return next;
    });
  }, [submitting, submitPin]);

  const handleBackspace = useCallback(() => {
    if (submitting) return;
    setError('');
    setPin((prev) => prev.slice(0, -1));
  }, [submitting]);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key >= '0' && e.key <= '9') {
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (e.key === 'Enter' && pin.length >= 4) {
        submitPin(pin);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendDigit, handleBackspace, submitPin, pin]);

  return (
    <main className="pin-screen">
      <img
        src="/favicon.svg"
        alt="Rose's Store logo"
        className="pin-logo"
        width="88"
        height="88"
      />
      <p className="pin-subtitle">Enter Rose&apos;s Store PIN</p>

      <div className={`pin-dots ${shaking ? 'shake' : ''}`} aria-label={`${pin.length} of ${PIN_LENGTH} digits entered`}>
        {Array.from({ length: PIN_LENGTH }).map((_, i) => (
          <span key={i} className={`pin-dot ${i < pin.length ? 'filled' : ''}`} />
        ))}
      </div>

      <p className="pin-error-msg" role="alert">
        {submitting ? 'Unlocking...' : error}
      </p>

      <div className="pin-keypad">
        {DIGITS.map((digit) => (
          <button
            key={digit}
            type="button"
            className="pin-key tabular-nums"
            disabled={submitting}
            onClick={() => appendDigit(digit)}
          >
            {digit}
          </button>
        ))}

        <button
          type="button"
          className="pin-key pin-key-action"
          disabled={submitting || pin.length === 0}
          onClick={handleBackspace}
          aria-label="Delete digit"
        >
          <Delete size={24} />
        </button>

        <button
          type="button"
          className="pin-key tabular-nums"
          disabled={submitting}
          onClick={() => appendDigit('0')}
        >
          0
        </button>

        <button
          type="button"
          className="pin-key pin-key-action"
          disabled={submitting || pin.length < 4}
          onClick={() => submitPin(pin)}
          aria-label="Unlock store"
        >
          <Check size={26} />
        </button>
      </div>
    </main>
  );
}