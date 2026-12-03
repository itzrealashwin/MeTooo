import { Activity, Database, RefreshCw, Server, TrainFront } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { env } from '../../config/env';
import { useHealthStatus } from '../../hooks/useHealthStatus';

export function HomePage() {
  const { livenessQuery, readinessQuery } = useHealthStatus();

  const isRefreshing = livenessQuery.isFetching || readinessQuery.isFetching;

  const backendReachable =
    livenessQuery.isSuccess || Boolean(readinessQuery.data?.backendReachable);
  const databaseReady = Boolean(readinessQuery.data?.databaseReady);

  const handleRefresh = (): void => {
    void livenessQuery.refetch();
    void readinessQuery.refetch();
  };

  return (
    <div className="space-y-4">
      <Card className="border-violet-800/50 bg-gradient-to-br from-violet-950/60 via-slate-900 to-sky-950/40">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600/20 text-violet-300">
            <TrainFront className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white">Foundation Ready</h1>
            <p className="mt-1 text-sm leading-relaxed text-slate-300">
              Mobile-first shell for Pune Metro passengers on the Purple and Aqua lines. This screen
              verifies live backend and MongoDB connectivity.
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-100">System Connectivity</h2>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              <Server className="h-4 w-4 text-slate-400" />
              <div>
                <p className="text-sm font-medium text-slate-200">Backend API</p>
                <p className="text-xs text-slate-400">
                  {livenessQuery.data?.data.service ?? 'metooo-backend'}
                </p>
              </div>
            </div>

            {livenessQuery.isLoading ? (
              <Badge variant="neutral">Checking</Badge>
            ) : backendReachable ? (
              <Badge variant="success">Reachable</Badge>
            ) : (
              <Badge variant="danger">Unreachable</Badge>
            )}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              <Database className="h-4 w-4 text-slate-400" />
              <div>
                <p className="text-sm font-medium text-slate-200">MongoDB</p>
                <p className="text-xs text-slate-400">
                  {readinessQuery.data?.latencyMs !== undefined
                    ? `Ping ${readinessQuery.data.latencyMs} ms`
                    : 'Readiness probe'}
                </p>
              </div>
            </div>

            {readinessQuery.isLoading ? (
              <Badge variant="neutral">Checking</Badge>
            ) : readinessQuery.isError ? (
              <Badge variant="danger">Offline</Badge>
            ) : databaseReady ? (
              <Badge variant="success">Ready</Badge>
            ) : (
              <Badge variant="warning">Unavailable</Badge>
            )}
          </div>
        </div>

        {(livenessQuery.isError || readinessQuery.isError) && (
          <p className="mt-3 rounded-lg border border-rose-900/60 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">
            {livenessQuery.error?.message ??
              readinessQuery.error?.message ??
              'Unable to reach backend health endpoint.'}
          </p>
        )}

        <div className="mt-4 border-t border-slate-800 pt-3 text-xs text-slate-400">
          API Endpoint: <code className="text-slate-300">{env.VITE_API_BASE_URL}</code>
        </div>
      </Card>
    </div>
  );
}
