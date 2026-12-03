import { useQuery } from '@tanstack/react-query';
import { fetchLivenessHealth, fetchReadinessHealth } from '../lib/api/health';

export function useHealthStatus() {
  const livenessQuery = useQuery({
    queryKey: ['health', 'live'],
    queryFn: () => fetchLivenessHealth(),
    refetchInterval: 30_000,
  });

  const readinessQuery = useQuery({
    queryKey: ['health', 'ready'],
    queryFn: () => fetchReadinessHealth(),
    refetchInterval: 30_000,
  });

  return {
    livenessQuery,
    readinessQuery,
  };
}
