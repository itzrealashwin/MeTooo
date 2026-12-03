import { AlertTriangle, Ban, Clock, RotateCcw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { usePassengerEntry } from '../../hooks/usePassengerEntry';
import { usePassengerSession } from '../../hooks/usePassengerSession';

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
      'This session is currently suspended and cannot access Pune Metro co-traveller features.',
    badgeLabel: 'SUSPENDED',
    badgeVariant: 'danger',
  },
};

export interface SessionStatusPageProps {
  variant: TerminalSessionVariant;
}

export function SessionStatusPage({ variant }: SessionStatusPageProps) {
  const navigate = useNavigate();
  const { resetToNew } = usePassengerSession();
  const { clearEntry } = usePassengerEntry();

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
              ) : variant === 'suspended' ? (
                <Ban className="h-5 w-5" />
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
