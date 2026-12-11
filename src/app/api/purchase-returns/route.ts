import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import {
  createPurchaseReturnSchema,
  returnsFilterQuerySchema,
} from "@/validations/returns";
import {
  createPurchaseReturn,
  getPurchaseReturns,
} from "@/services/purchase-return.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const currentUser = await getCurrentUser(request);
  if (!currentUser) {
    return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  }
  if (!hasPermission(currentUser, "returns:view") && !hasPermission(currentUser, "suppliers:view")) {
    return errorResponse(
      "Forbidden: You lack permission to view purchase returns",
      HTTP_STATUS.FORBIDDEN
    );
  }

  const { searchParams } = new URL(request.url);
  const parsedQuery = returnsFilterQuerySchema.safeParse({
    search: searchParams.get("search") || undefined,
    status: searchParams.get("status") || undefined,
    startDate: searchParams.get("startDate") || undefined,
    endDate: searchParams.get("endDate") || undefined,
    page: searchParams.get("page") ? Number(searchParams.get("page")) : 1,
    limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 20,
  });
  if (!parsedQuery.success) {
    return errorResponse(parsedQuery.error.issues.map((i) => i.message).join(", "), HTTP_STATUS.BAD_REQUEST);
  }

  try {
    const result = await getPurchaseReturns(parsedQuery.data);
    return successResponse(result);
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to load purchase returns",
      HTTP_STATUS.INTERNAL_SERVER_ERROR
    );
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const currentUser = await getCurrentUser(request);
  if (!currentUser) {
    return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  }
  if (!hasPermission(currentUser, "returns:create") && !hasPermission(currentUser, "returns:manage")) {
    return errorResponse(
      "Forbidden: You lack permission to create purchase returns",
      HTTP_STATUS.FORBIDDEN
    );
  }

  try {
    const body = await request.json();
    const parsed = createPurchaseReturnSchema.safeParse(body);
    if (!parsed.success) {
      const errorMsg = parsed.error.issues.map((i) => i.message).join(", ");
      return errorResponse(errorMsg, HTTP_STATUS.BAD_REQUEST);
    }

    const purchaseReturn = await createPurchaseReturn(parsed.data, {
      id: currentUser.id,
      name: currentUser.name,
      ip: request.headers.get("x-forwarded-for") || undefined,
    });

    return successResponse(
      { purchaseReturn, message: "Purchase return created successfully" },
      HTTP_STATUS.CREATED
    );
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to create purchase return",
      HTTP_STATUS.BAD_REQUEST
    );
  }
}

