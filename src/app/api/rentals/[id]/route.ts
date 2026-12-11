import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { getEquipmentRentalById } from "@/services/rental.service";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(
  request: NextRequest,
  { params }: RouteParams
): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "billing:view") && !hasPermission(user, "settings:view")) {
    return errorResponse("Forbidden", HTTP_STATUS.FORBIDDEN);
  }

  const { id } = await params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return errorResponse("Invalid rental ID", HTTP_STATUS.BAD_REQUEST);
  }

  try {
    const rental = await getEquipmentRentalById(id);
    if (!rental) {
      return errorResponse("Rental record not found", HTTP_STATUS.NOT_FOUND);
    }
    return successResponse({ rental });
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to load rental details",
      HTTP_STATUS.INTERNAL_SERVER_ERROR
    );
  }
}

