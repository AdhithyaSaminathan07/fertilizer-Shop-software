import mongoose from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { updateLocationSchema } from "@/validations/warehouse";
import { getLocationById, updateLocation } from "@/services/warehouse.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "warehouse:view") && !hasPermission(user, "inventory:read")) {
    return errorResponse("Forbidden", HTTP_STATUS.FORBIDDEN);
  }

  try {
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse("Invalid location ID", HTTP_STATUS.BAD_REQUEST);
    }
    const location = await getLocationById(id);
    return successResponse({ location });
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to load location",
      HTTP_STATUS.NOT_FOUND
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "warehouse:manage")) {
    return errorResponse("Forbidden: Missing warehouse management permission", HTTP_STATUS.FORBIDDEN);
  }

  try {
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse("Invalid location ID", HTTP_STATUS.BAD_REQUEST);
    }
    const body = await request.json();
    const parsed = updateLocationSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(
        parsed.error.issues.map((i) => i.message).join(", "),
        HTTP_STATUS.BAD_REQUEST
      );
    }

    const location = await updateLocation(id, parsed.data, {
      id: user.id,
      name: user.name,
      ip: request.headers.get("x-forwarded-for") || undefined,
    });

    return successResponse({ location });
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to update location",
      HTTP_STATUS.BAD_REQUEST
    );
  }
}

