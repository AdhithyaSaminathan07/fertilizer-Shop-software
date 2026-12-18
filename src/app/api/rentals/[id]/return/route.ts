import mongoose from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { returnRentalSchema } from "@/validations/rental";
import { returnEquipmentRental } from "@/services/rental.service";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(
  request: NextRequest,
  { params }: RouteParams
): Promise<NextResponse> {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  if (!hasPermission(user, "billing:create")) {
    return errorResponse("Forbidden: Missing permission to return equipment rentals", HTTP_STATUS.FORBIDDEN);
  }

  const { id } = await params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return errorResponse("Invalid rental ID", HTTP_STATUS.BAD_REQUEST);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid JSON payload", HTTP_STATUS.BAD_REQUEST);
  }

  const parsed = returnRentalSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      parsed.error.issues.map((i) => i.message).join(", "),
      HTTP_STATUS.BAD_REQUEST
    );
  }

  try {
    const result = await returnEquipmentRental(id, parsed.data, {
      id: user.id,
      name: user.name,
      ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1",
    });
    return successResponse({ rental: result.rental, sale: result.sale });
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to return equipment",
      HTTP_STATUS.BAD_REQUEST
    );
  }
}

