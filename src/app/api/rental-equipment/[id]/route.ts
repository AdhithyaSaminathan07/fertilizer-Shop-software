import mongoose from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { updateRentalEquipmentSchema } from "@/validations/rental";
import { updateRentalEquipment } from "@/services/rental.service";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PATCH(
  request: NextRequest,
  { params }: RouteParams
): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "settings:manage")) {
    return errorResponse("Forbidden: Missing settings management permission", HTTP_STATUS.FORBIDDEN);
  }

  const { id } = await params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return errorResponse("Invalid equipment ID", HTTP_STATUS.BAD_REQUEST);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid JSON payload", HTTP_STATUS.BAD_REQUEST);
  }

  const parsed = updateRentalEquipmentSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      parsed.error.issues.map((i) => i.message).join(", "),
      HTTP_STATUS.BAD_REQUEST
    );
  }

  try {
    const equipment = await updateRentalEquipment(id, parsed.data, {
      id: user.id,
      name: user.name,
      ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1",
    });
    return successResponse({ equipment });
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to update rental equipment",
      HTTP_STATUS.BAD_REQUEST
    );
  }
}

