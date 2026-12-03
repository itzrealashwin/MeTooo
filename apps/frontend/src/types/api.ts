export interface ApiMeta {
  requestId: string;
  timestamp?: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  message: string;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta: ApiMeta;
}

export interface LivenessPayload {
  status: 'ok';
  service: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface ReadinessPayload {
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
