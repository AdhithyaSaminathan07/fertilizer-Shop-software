import type { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB, getDatabaseStatus, isDatabaseConnected, checkTransactionSupport } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { successResponse } from "@/lib/api-response";
import type { HealthCheckData } from "@/types";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const env = getEnv();

  // Attempt connection safely if not already connected
  if (!isDatabaseConnected()) {
    try {
      await connectDB();
    } catch {
      // Gracefully handle: status will safely reflect actual state without leaking credentials
    }
  }

  const dbConnected = isDatabaseConnected();
  const dbStatus = getDatabaseStatus();
  const dbName = dbConnected
    ? mongoose.connection.db?.databaseName || undefined
    : undefined;
  const txDiag = dbConnected ? await checkTransactionSupport() : undefined;

  const healthData: HealthCheckData = {
    status: dbConnected ? "healthy" : "degraded",
    environment: process.env.APP_ENV || env.APP_ENV,
    nodeEnv: env.NODE_ENV,
    database: {
      status: dbStatus,
      connected: dbConnected,
      name: dbName,
      transactionsSupported: txDiag?.transactionsSupported,
      topology: txDiag?.topology,
      replicaSetName: txDiag?.replicaSetName,
      transactionDiagnostic: txDiag?.message,
    },
    uptime: process.uptime(),
  };

  return successResponse(healthData);
}
