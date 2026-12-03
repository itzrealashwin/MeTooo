import { ArrowRight, Loader2, ShieldCheck, TrainFront } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { usePassengerEntry } from '../../hooks/usePassengerEntry';
import { usePassengerSession } from '../../hooks/usePassengerSession';
import { ApiClientError } from '../../lib/api/client';
import { createAnonymousSession } from '../sessions/sessions.api';
import { DISPLAY_NAME_RULES, validateDisplayName } from './display-name';

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  return `metooo-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
}

function getFriendlySessionError(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.statusCode >= 500) {
      return 'Metooo could not start your session right now. Please try again.';
    }
    if (error.statusCode === 0) {
      return 'Unable to reach Metooo right now. Check your connection and try again.';
    }
    return error.message;
  }

  return 'Unable to start your anonymous session right now. Please try again.';
}

export function WelcomePage() {
  const navigate = useNavigate();
  const { entry, setEntry } = usePassengerEntry();
  const { session, setSession, applySuspensionError } = usePassengerSession();

  const [rawName, setRawName] = useState(session?.displayName ?? entry?.displayName ?? '');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Reuse the same idempotency key across retries for the same logical display-name submission.
  const idempotencyRef = useRef<{ displayName: string; key: string } | null>(null);

  const trimmedLength = [...rawName.normalize('NFC').trim().replace(/ {2,}/g, ' ')].length;

  const getIdempotencyKey = (displayName: string): string => {
    if (idempotencyRef.current && idempotencyRef.current.displayName === displayName) {
      return idempotencyRef.current.key;
    }

    const nextKey = generateIdempotencyKey();
    idempotencyRef.current = { displayName, key: nextKey };
    return nextKey;
  };

  const handleNameChange = (nextValue: string): void => {
    setRawName(nextValue);
    if (errorMessage) {
      setErrorMessage(null);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const clientCheck = validateDisplayName(rawName);
    if (!clientCheck.valid) {
      setErrorMessage(clientCheck.message);
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const idempotencyKey = getIdempotencyKey(clientCheck.displayName);
      const createdSession = await createAnonymousSession(clientCheck.displayName, idempotencyKey);

      setSession(createdSession);
      setEntry({
        displayName: createdSession.displayName,
        normalizedName: clientCheck.normalizedName,
        availabilityStatus: 'pending_room_context',
      });

      idempotencyRef.current = null;
      navigate('/entry/next', { state: { session: createdSession } });
    } catch (err) {
      if (applySuspensionError(err)) {
        navigate('/session/suspended', { replace: true });
        return;
      }
      setErrorMessage(getFriendlySessionError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="border-violet-800/50 bg-gradient-to-br from-violet-950/60 via-slate-900 to-sky-950/40">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600/20 text-violet-300">
            <TrainFront className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white">Welcome aboard Pune Metro</h1>
            <p className="mt-1 text-sm leading-relaxed text-slate-300">
              Connect anonymously with fellow commuters travelling on your train. No phone number,
              OTP, or account required—just pick a display name for this ride.
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="passenger-display-name"
                className="text-sm font-semibold text-slate-100"
              >
                Display name
              </label>
              <span className="text-xs text-slate-400">
                {trimmedLength}/{DISPLAY_NAME_RULES.maxLength}
              </span>
            </div>

            <Input
              id="passenger-display-name"
              name="displayName"
              type="text"
              autoComplete="off"
              autoCapitalize="words"
              placeholder="e.g. Aarav or रोहन"
              value={rawName}
              disabled={isSubmitting}
              hasError={Boolean(errorMessage)}
              aria-invalid={Boolean(errorMessage)}
              aria-describedby={errorMessage ? 'display-name-error' : 'display-name-hint'}
              onChange={(event) => handleNameChange(event.target.value)}
            />

            <p id="display-name-hint" className="mt-1.5 text-xs text-slate-400">
              Use {DISPLAY_NAME_RULES.minLength}–{DISPLAY_NAME_RULES.maxLength} letters and spaces.
              Shown only to passengers on your metro ride.
            </p>

            {errorMessage && (
              <p
                id="display-name-error"
                role="alert"
                className="mt-3 rounded-lg border border-rose-900/60 bg-rose-950/40 px-3 py-2 text-xs text-rose-300"
              >
                {errorMessage}
              </p>
            )}
          </div>

          <Button type="submit" variant="primary" disabled={isSubmitting} className="w-full">
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Starting session...
              </>
            ) : (
              <>
                Continue
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </Button>
        </form>

        <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-sky-400" />
            Anonymous ride identity
          </span>
          <Link to="/system-status" className="text-slate-400 underline hover:text-slate-200">
            System status
          </Link>
        </div>
      </Card>
    </div>
  );
}
