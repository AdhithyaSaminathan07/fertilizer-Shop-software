import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { getDailyBillsReport } from "@/services/daily-bills-report.service";

const YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const currentUser = await getCurrentUser(request);
  if (!currentUser) {
    return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  }
  if (!hasPermission(currentUser, "billing:view")) {
    return errorResponse(
      "Forbidden: You lack permission to view billing and sales reports",
      HTTP_STATUS.FORBIDDEN
    );
  }

  const { searchParams } = new URL(request.url);
  const startDate = searchParams.get("startDate") || undefined;
  const endDate = searchParams.get("endDate") || undefined;

  if (startDate && !YMD_REGEX.test(startDate)) {
    return errorResponse("Invalid startDate format (expected YYYY-MM-DD)", HTTP_STATUS.BAD_REQUEST);
  }
  if (endDate && !YMD_REGEX.test(endDate)) {
    return errorResponse("Invalid endDate format (expected YYYY-MM-DD)", HTTP_STATUS.BAD_REQUEST);
  }
  if (startDate && endDate && endDate < startDate) {
    return errorResponse("endDate cannot be earlier than startDate", HTTP_STATUS.BAD_REQUEST);
  }

  try {
    const data = await getDailyBillsReport({
      startDate,
      endDate,
      canViewCustomerPayments: hasPermission(currentUser, "farmers:view"),
      canViewExpenses: hasPermission(currentUser, "expenses:view"),
      canViewCashbook: hasPermission(currentUser, "cashbook:view"),
    });
    return successResponse(data);
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to load day-wise bills report",
      HTTP_STATUS.INTERNAL_SERVER_ERROR
    );
  }
}

