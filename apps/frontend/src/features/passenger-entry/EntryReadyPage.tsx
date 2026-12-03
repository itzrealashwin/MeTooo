import { ArrowLeft, CheckCircle2, UserRound } from 'lucide-react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { usePassengerEntry } from '../../hooks/usePassengerEntry';
import type { PassengerEntryDraft } from './passenger-entry-context';

function isEntryDraft(value: unknown): value is PassengerEntryDraft {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.displayName === 'string' &&
    record.displayName.length > 0 &&
    typeof record.normalizedName === 'string' &&
    record.normalizedName.length > 0
  );
}

/**
 * Integration boundary handoff for Submodule 1B (Anonymous Session Creation).
 * Blocks direct access if no validated display name is held in application state.
 */
export function EntryReadyPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { entry } = usePassengerEntry();

  const navigationDraft = isEntryDraft(location.state) ? location.state : null;
  const activeDraft = entry ?? navigationDraft;

  if (!activeDraft) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="space-y-4">
      <Card className="border-violet-800/50 bg-gradient-to-br from-violet-950/60 via-slate-900 to-sky-950/40">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600/20 text-violet-300">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white">Display name ready</h1>
            <p className="mt-1 text-sm leading-relaxed text-slate-300">
              Your display name is validated and held in memory for the next boarding step.
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              <UserRound className="h-4 w-4 text-slate-400" />
              <div>
                <p className="text-sm font-medium text-slate-200">{activeDraft.displayName}</p>
                <p className="text-xs text-slate-400">
                  Normalized key:{' '}
                  <code className="text-slate-300">{activeDraft.normalizedName}</code>
                </p>
              </div>
            </div>
            <Badge variant="success">Validated</Badge>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3">
            <div>
              <p className="text-sm font-medium text-slate-200">Next Integration Step</p>
              <p className="text-xs text-slate-400">
                Anonymous session &amp; train-room check (Submodule 1B)
              </p>
            </div>
            <Badge variant="neutral">Pending 1B</Badge>
          </div>
        </div>

        <div className="mt-4">
          <Button
            type="button"
            variant="secondary"
            onClick={() => navigate('/')}
            className="w-full py-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Change display name
          </Button>
        </div>
      </Card>
    </div>
  );
}
