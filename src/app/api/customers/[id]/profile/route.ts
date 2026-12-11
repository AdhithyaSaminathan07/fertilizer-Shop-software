import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { getCustomerFullProfile } from "@/services/customer.service";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const currentUser = await getCurrentUser(request);
  if (!currentUser) {
    return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  }
  if (
    !hasPermission(currentUser, "farmers:view") &&
    !hasPermission(currentUser, "billing:view") &&
    !hasPermission(currentUser, "ledger:view")
  ) {
    return errorResponse(
      "Forbidden: You lack permission to view customer profiles",
      HTTP_STATUS.FORBIDDEN
    );
  }

  const { id } = await params;
  if (!id) {
    return errorResponse("Missing customer ID", HTTP_STATUS.BAD_REQUEST);
  }

  try {
    const profile = await getCustomerFullProfile(id);
    if (!profile) {
      return errorResponse("Customer not found", HTTP_STATUS.NOT_FOUND);
    }
    return successResponse(profile);
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to load customer profile",
      HTTP_STATUS.INTERNAL_SERVER_ERROR
    );
  }
}

