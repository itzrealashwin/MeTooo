import { checkDatabaseHealth, type DatabaseHealth } from '../../config/database.js';

export interface LivenessStatus {
  status: 'ok';
  service: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface ReadinessStatus {
  ready: boolean;
  status: 'ready' | 'not_ready';
  checks: {
    database: {
      status: 'up' | 'down';
      latencyMs?: number;
    };
  };
  timestamp: string;
}

export type DatabaseHealthChecker = (timeoutMs: number) => Promise<DatabaseHealth>;

export class HealthService {
  private readonly checkDb: DatabaseHealthChecker;
  private readonly dbTimeoutMs: number;

  constructor(options?: { checkDb?: DatabaseHealthChecker; dbTimeoutMs?: number }) {
    this.checkDb = options?.checkDb ?? checkDatabaseHealth;
    this.dbTimeoutMs = options?.dbTimeoutMs ?? 3_000;
  }

  getLivenessStatus(): LivenessStatus {
    return {
      status: 'ok',
      service: 'metooo-backend',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  async getReadinessStatus(): Promise<ReadinessStatus> {
    const dbHealth = await this.checkDb(this.dbTimeoutMs);

    return {
      ready: dbHealth.connected,
      status: dbHealth.connected ? 'ready' : 'not_ready',
      checks: {
        database: {
          status: dbHealth.connected ? 'up' : 'down',
          ...(dbHealth.latencyMs !== undefined ? { latencyMs: dbHealth.latencyMs } : {}),
        },
      },
      timestamp: new Date().toISOString(),
    };
  }
}
