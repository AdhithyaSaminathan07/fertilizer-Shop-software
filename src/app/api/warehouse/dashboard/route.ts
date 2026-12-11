import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { getWarehouseDashboard } from "@/services/warehouse.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "warehouse:view") && !hasPermission(user, "inventory:read")) {
    return errorResponse("Forbidden: Missing warehouse view permission", HTTP_STATUS.FORBIDDEN);
  }

  try {
    const { searchParams } = new URL(request.url);
    const locationId = searchParams.get("locationId") || undefined;
    const startDate = searchParams.get("startDate") || undefined;
    const endDate = searchParams.get("endDate") || undefined;

    const dashboard = await getWarehouseDashboard({ locationId, startDate, endDate });
    return successResponse(dashboard);
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to load warehouse dashboard",
      HTTP_STATUS.INTERNAL_SERVER_ERROR
    );
  }
}

