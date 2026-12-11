export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  details?: unknown;
  timestamp: string;
}

export type DatabaseConnectionStatus =
  | "connected"
  | "connecting"
  | "disconnecting"
  | "disconnected"
  | "uninitialized";

export interface HealthCheckData {
  status: "healthy" | "degraded";
  environment: string;
  nodeEnv?: string;
  database: {
    status: DatabaseConnectionStatus;
    connected: boolean;
    name?: string;
    transactionsSupported?: boolean;
    topology?: "replica_set" | "sharded" | "standalone" | "unknown";
    replicaSetName?: string;
    transactionDiagnostic?: string;
  };
  uptime: number;
}

