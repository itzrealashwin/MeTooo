import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { usePassengerEntry } from '../../hooks/usePassengerEntry';
import { usePassengerSession } from '../../hooks/usePassengerSession';
import { ApiClientError } from '../../lib/api/client';
import { getSessionSuspensionStatus, type SuspensionDetails } from './sessions.api';

export type TerminalSessionVariant = 'expired' | 'revoked' | 'suspended';

const VARIANT_CONTENT: Record<
  TerminalSessionVariant,
  {
    title: string;
    description: string;
    badgeLabel: string;
    badgeVariant: 'warning' | 'danger';
  }
> = {
  expired: {
    title: 'Session expired',
    description:
      'Your anonymous Metooo ride session has expired. Start a fresh entry to continue on Pune Metro.',
    badgeLabel: 'EXPIRED',
    badgeVariant: 'warning',
  },
  revoked: {
    title: 'Access revoked',
    description:
      'This anonymous passenger session has been closed or revoked. Please start a fresh entry.',
    badgeLabel: 'ACCESS_REVOKED',
    badgeVariant: 'danger',
  },
  suspended: {
    title: 'Access temporarily suspended',
    description:
      'Repeated confirmed outside-Metro verification attempts triggered a temporary 24-hour suspension on this session.',
    badgeLabel: 'SUSPENDED',
    badgeVariant: 'danger',
  },
};

function formatSuspensionReason(reason: string | null): string {
  if (reason === 'MAX_VIOLATIONS_REACHED') {
    return '5 confirmed outside-Metro checks within the violation window';
  }
  return reason ?? 'Repeated confirmed access policy violations';
}

function formatRemainingDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  if (totalSeconds === 0) {
    return '0m remaining';
  }

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m remaining`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s remaining`;
  }
  return `${seconds}s remaining`;
}

function SuspendedSessionView() {
  const navigate = useNavigate();
  const { suspensionInfo, refreshSessionStatus, resetToNew } = usePassengerSession();
  const { clearEntry } = usePassengerEntry();

  const [details, setDetails] = useState<SuspensionDetails | null>(() => suspensionInfo ?? null);
  const [remainingMs, setRemainingMs] = useState<number>(() => suspensionInfo?.remainingMs ?? 0);
  const [isChecking, setIsChecking] = useState(false);
  const [isContinuing, setIsContinuing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const applyFetchedStatus = useCallback((next: SuspensionDetails): void => {
    setDetails(next);
    setRemainingMs(Math.max(0, next.remainingMs));
    setLoadError(null);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        const fetched = await getSessionSuspensionStatus(controller.signal);
        if (!controller.signal.aborted) {
          applyFetchedStatus(fetched);
        }
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }
        if (
          err instanceof ApiClientError &&
          (err.code === 'SESSION_MISSING' || err.code === 'SESSION_INVALID')
        ) {
          applyFetchedStatus({
            suspended: false,
            status: 'NONE',
            banId: null,
            reason: null,
            startedAt: null,
            expiresAt: null,
            remainingMs: 0,
            serverTime: new Date().toISOString(),
          });
          return;
        }
        setLoadError('Unable to refresh live suspension status right now. Please retry.');
      }
    })();

    return () => {
      controller.abort();
    };
  }, [applyFetchedStatus]);

  useEffect(() => {
    if (!details?.suspended || !details.expiresAt) {
      return;
    }

    const expiresAtMs = Date.parse(details.expiresAt);
    const serverTimeMs = Date.parse(details.serverTime);
    if (!Number.isFinite(expiresAtMs)) {
      return;
    }

    const serverOffsetMs = Number.isFinite(serverTimeMs) ? serverTimeMs - Date.now() : 0;

    const updateRemaining = (): number => {
      const next = Math.max(0, expiresAtMs - (Date.now() + serverOffsetMs));
      setRemainingMs(next);
      return next;
    };

    const intervalId = setInterval(() => {
      const left = updateRemaining();
      if (left <= 0) {
        clearInterval(intervalId);
      }
    }, 1_000);

    return () => {
      clearInterval(intervalId);
    };
  }, [details]);

  const handleManualCheck = async (): Promise<void> => {
    if (isChecking) {
      return;
    }

    setIsChecking(true);
    setLoadError(null);

    try {
      const fetched = await getSessionSuspensionStatus();
      applyFetchedStatus(fetched);
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        (err.code === 'SESSION_MISSING' || err.code === 'SESSION_INVALID')
      ) {
        applyFetchedStatus({
          suspended: false,
          status: 'NONE',
          banId: null,
          reason: null,
          startedAt: null,
          expiresAt: null,
          remainingMs: 0,
          serverTime: new Date().toISOString(),
        });
      } else {
        setLoadError('Unable to reach Metooo right now. Check your connection and retry.');
      }
    } finally {
      setIsChecking(false);
    }
  };

  const handleContinueAfterExpiry = async (): Promise<void> => {
    if (isContinuing) {
      return;
    }

    setIsContinuing(true);
    try {
      clearEntry();
      await refreshSessionStatus();
      if (details?.status === 'NONE') {
        resetToNew();
        navigate('/', { replace: true });
      }
    } finally {
      setIsContinuing(false);
    }
  };

  const content = VARIANT_CONTENT.suspended;
  const isInitialLoading = details === null && loadError === null;
  const isActivelySuspended = details !== null && details.suspended && remainingMs > 0;
  const isCleared =
    details !== null && (!details.suspended || (details.suspended && remainingMs === 0));

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-950 text-rose-400">
              <Ban className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-white">{content.title}</h1>
              <p className="mt-1 text-sm leading-relaxed text-slate-300">{content.description}</p>
            </div>
          </div>
          <Badge variant={isCleared ? 'success' : content.badgeVariant}>
            {isCleared ? 'CLEARED' : content.badgeLabel}
          </Badge>
        </div>

        <div className="mt-4 space-y-3">
          {isInitialLoading && (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3 text-xs text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin text-violet-400" />
              Checking live suspension status...
            </div>
          )}

          {loadError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-900/60 bg-rose-950/40 px-3 py-2.5 text-xs text-rose-300"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <p>{loadError}</p>
              </div>
            </div>
          )}

          {isActivelySuspended && details && (
            <>
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Reason</span>
                  <span className="text-right font-medium text-slate-200">
                    {formatSuspensionReason(details.reason)}
                  </span>
                </div>
                {details.startedAt && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Suspended at</span>
                    <span className="text-slate-300">
                      {new Date(details.startedAt).toLocaleString()}
                    </span>
                  </div>
                )}
                {details.expiresAt && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Expires at</span>
                    <span className="font-medium text-amber-200">
                      {new Date(details.expiresAt).toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2">
                  <span className="flex items-center gap-1.5 text-slate-400">
                    <Clock className="h-3.5 w-3.5 text-rose-400" />
                    Remaining time
                  </span>
                  <span className="font-semibold text-rose-300">
                    {formatRemainingDuration(remainingMs)}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3 text-xs leading-relaxed text-slate-300">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                  <p>
                    Think this suspension happened in error? Wait until the expiry time above for
                    automatic clearance, or reference Ban ID{' '}
                    <code className="text-slate-200">{details.banId ?? 'active'}</code> when
                    contacting Pune Metro commuter support. Fresh Metro GPS verification will be
                    required once reinstated.
                  </p>
                </div>
              </div>
            </>
          )}

          {isCleared && (
            <div className="rounded-xl border border-emerald-800/70 bg-emerald-950/40 px-3.5 py-3 text-xs text-emerald-200">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <p>
                  {details?.status === 'REVOKED'
                    ? 'This suspension was lifted after review. You must complete a fresh Pune Metro GPS verification before joining train rooms.'
                    : 'Your temporary 24-hour suspension has expired. You can now continue and verify your Pune Metro presence.'}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 space-y-2.5">
          {isCleared ? (
            <Button
              type="button"
              variant="primary"
              disabled={isContinuing}
              onClick={() => void handleContinueAfterExpiry()}
              className="w-full"
            >
              {isContinuing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Restoring access...
                </>
              ) : (
                <>
                  <RotateCcw className="h-4 w-4" />
                  Continue to verification
                </>
              )}
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              disabled={isChecking}
              onClick={() => void handleManualCheck()}
              className="w-full"
            >
              {isChecking ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Checking suspension status...
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" />
                  Check suspension status
                </>
              )}
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}

export interface SessionStatusPageProps {
  variant: TerminalSessionVariant;
}

export function SessionStatusPage({ variant }: SessionStatusPageProps) {
  const navigate = useNavigate();
  const { resetToNew } = usePassengerSession();
  const { clearEntry } = usePassengerEntry();

  if (variant === 'suspended') {
    return <SuspendedSessionView />;
  }

  const content = VARIANT_CONTENT[variant];

  const handleStartFresh = (): void => {
    clearEntry();
    resetToNew();
    navigate('/', { replace: true });
  };

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-950 text-rose-400">
              {variant === 'expired' ? (
                <Clock className="h-5 w-5" />
              ) : (
                <AlertTriangle className="h-5 w-5" />
              )}
            </div>
            <div>
              <h1 className="text-base font-semibold text-white">{content.title}</h1>
              <p className="mt-1 text-sm leading-relaxed text-slate-300">{content.description}</p>
            </div>
          </div>
          <Badge variant={content.badgeVariant}>{content.badgeLabel}</Badge>
        </div>

        <div className="mt-4">
          <Button type="button" variant="primary" onClick={handleStartFresh} className="w-full">
            <RotateCcw className="h-4 w-4" />
            Start fresh entry
          </Button>
        </div>
      </Card>
    </div>
  );
}
