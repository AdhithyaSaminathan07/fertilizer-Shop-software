import mongoose from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { HTTP_STATUS } from "@/constants/http-status";
import { updateSalesReturnSchema } from "@/validations/returns";
import {
  getSalesReturnById,
  updateSalesReturn,
  recordSalesReturnRefund,
} from "@/services/sales-return.service";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const currentUser = await getCurrentUser(request);
  if (!currentUser) {
    return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  }
  if (!hasPermission(currentUser, "returns:view") && !hasPermission(currentUser, "billing:view")) {
    return errorResponse(
      "Forbidden: You lack permission to view sales return details",
      HTTP_STATUS.FORBIDDEN
    );
  }

  const { id } = await params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return errorResponse("Invalid sales return ID", HTTP_STATUS.BAD_REQUEST);
  }

  try {
    const salesReturn = await getSalesReturnById(id);
    return successResponse({ salesReturn });
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Sales return not found",
      HTTP_STATUS.NOT_FOUND
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const currentUser = await getCurrentUser(request);
  if (!currentUser) {
    return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  }
  if (!hasPermission(currentUser, "returns:create") && !hasPermission(currentUser, "returns:manage")) {
    return errorResponse(
      "Forbidden: You lack permission to edit sales returns",
      HTTP_STATUS.FORBIDDEN
    );
  }

  const { id } = await params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return errorResponse("Invalid sales return ID", HTTP_STATUS.BAD_REQUEST);
  }

  try {
    const body = await request.json();
    const parsed = updateSalesReturnSchema.safeParse(body);
    if (!parsed.success) {
      const errorMsg = parsed.error.issues.map((i) => i.message).join(", ");
      return errorResponse(errorMsg, HTTP_STATUS.BAD_REQUEST);
    }

    const updated = await updateSalesReturn(id, parsed.data, {
      id: currentUser.id,
      name: currentUser.name,
      ip: request.headers.get("x-forwarded-for") || undefined,
    });

    return successResponse({
      salesReturn: updated,
      message: "Sales return updated successfully",
    });
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to update sales return",
      HTTP_STATUS.BAD_REQUEST
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const currentUser = await getCurrentUser(request);
  if (!currentUser) {
    return errorResponse("Authentication required", HTTP_STATUS.UNAUTHORIZED);
  }
  if (!hasPermission(currentUser, "returns:approve") && !hasPermission(currentUser, "returns:manage")) {
    return errorResponse(
      "Forbidden: You lack permission to record return refund settlements",
      HTTP_STATUS.FORBIDDEN
    );
  }

  const { id } = await params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return errorResponse("Invalid sales return ID", HTTP_STATUS.BAD_REQUEST);
  }

  try {
    const body = await request.json();
    const parsed = z
      .object({
        action: z.literal("record_refund"),
        amount: z.number().finite().positive(),
        method: z.enum(["CASH", "UPI", "BANK_TRANSFER", "CHEQUE"]),
        date: z.string().optional(),
        reference: z.string().trim().max(100).optional(),
        notes: z.string().trim().max(500).optional(),
        idempotencyKey: z.string().trim().min(4).max(128).optional(),
      })
      .safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues.map((i) => i.message).join(", "), HTTP_STATUS.BAD_REQUEST);
    }

    const salesReturn = await recordSalesReturnRefund(
      id,
      {
        amount: parsed.data.amount,
        method: parsed.data.method,
        date: parsed.data.date,
        reference: parsed.data.reference,
        notes: parsed.data.notes,
        idempotencyKey: parsed.data.idempotencyKey,
      },
      {
        id: currentUser.id,
        name: currentUser.name,
        ip: request.headers.get("x-forwarded-for") || undefined,
      }
    );

    return successResponse({ salesReturn, message: "Sales return refund recorded" });
  } catch (err) {
    return errorResponse(
      err instanceof Error ? err.message : "Failed to record sales return refund",
      HTTP_STATUS.BAD_REQUEST
    );
  }
}

