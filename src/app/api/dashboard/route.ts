import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { getDashboardData } from "@/services/dashboard.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) {
    return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  }

  try {
    const { searchParams } = new URL(request.url);
    const period = searchParams.get("period") || "TODAY";
    const fromDate = searchParams.get("fromDate") || undefined;
    const toDate = searchParams.get("toDate") || undefined;

    const data = await getDashboardData({ period, fromDate, toDate, user });
    return successResponse(data);
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to load dashboard data",
      HTTP_STATUS.INTERNAL_SERVER_ERROR
    );
  }
}

