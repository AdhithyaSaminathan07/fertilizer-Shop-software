import { z } from "zod";

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const createRentalEquipmentSchema = z.object({
  name: z.string().trim().min(2, "Equipment name must be at least 2 characters").max(120),
  code: z.string().trim().max(40).optional().or(z.literal("")),
  dailyRate: z.number().min(0, "Rental rate per day cannot be negative"),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
});

export const updateRentalEquipmentSchema = z.object({
  name: z.string().trim().min(2, "Equipment name must be at least 2 characters").max(120).optional(),
  code: z.string().trim().max(40).optional().or(z.literal("")),
  dailyRate: z.number().min(0, "Rental rate per day cannot be negative").optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
});

export const issueRentalItemSchema = z.object({
  equipmentId: z.string().regex(OBJECT_ID_REGEX, "Valid equipment selection is required"),
  dailyRate: z.number().min(0, "Daily rental rate cannot be negative"),
});

export const issueRentalSchema = z
  .object({
    customerName: z.string().trim().min(2, "Customer name must be at least 2 characters").max(120),
    customerPhone: z.string().trim().max(20).optional().or(z.literal("")),
    issueDate: z
      .string()
      .refine((val) => !val || !isNaN(Date.parse(val)), "Valid issue date is required")
      .optional(),
    items: z.array(issueRentalItemSchema).min(1, "Select at least one equipment item").optional(),
    // Backward compatibility for single-item payloads
    equipmentId: z.string().regex(OBJECT_ID_REGEX, "Valid equipment selection is required").optional(),
    dailyRate: z.number().min(0, "Daily rental rate cannot be negative").optional(),
    agreementAccepted: z.literal(true, {
      message: "Customer must accept the rental responsibility agreement",
    }),
  })
  .superRefine((data, ctx) => {
    const hasItems = Array.isArray(data.items) && data.items.length > 0;
    const hasLegacy = Boolean(data.equipmentId) && data.dailyRate !== undefined;
    if (!hasItems && !hasLegacy) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "At least one equipment item is required",
        path: ["items"],
      });
    }
    if (hasItems && data.items) {
      const seen = new Set<string>();
      for (let i = 0; i < data.items.length; i++) {
        const id = data.items[i].equipmentId;
        if (seen.has(id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Duplicate equipment cannot be selected in the same rental",
            path: ["items", i, "equipmentId"],
          });
        }
        seen.add(id);
      }
    }
  });

export const returnRentalItemSchema = z.object({
  equipmentId: z.string().regex(OBJECT_ID_REGEX, "Valid equipment ID is required"),
  returnDate: z
    .string()
    .refine((val) => !val || !isNaN(Date.parse(val)), "Valid return date is required")
    .optional(),
  returnCondition: z.enum(["GOOD", "DAMAGED"]),
});

export const returnRentalPaymentSchema = z.object({
  method: z.enum(["CASH", "UPI", "CREDIT", "SPLIT", "ADVANCE"]),
  cashAmount: z.number().min(0).default(0),
  upiAmount: z.number().min(0).default(0),
  upiReference: z.string().trim().max(100).optional(),
  creditAmount: z.number().min(0).default(0),
});

export const returnRentalSchema = z
  .object({
    items: z.array(returnRentalItemSchema).min(1).optional(),
    returnDate: z
      .string()
      .refine((val) => !val || !isNaN(Date.parse(val)), "Valid return date is required")
      .optional(),
    returnCondition: z.enum(["GOOD", "DAMAGED"]).optional(),
    amountReceived: z.number().min(0, "Amount received cannot be negative").default(0),
    notes: z.string().trim().max(500).optional().or(z.literal("")),
    customerId: z.string().regex(OBJECT_ID_REGEX, "Valid customer ID is required").optional(),
    payment: returnRentalPaymentSchema.optional(),
  })
  .superRefine((data, ctx) => {
    const hasItems = Array.isArray(data.items) && data.items.length > 0;
    const hasLegacy = Boolean(data.returnCondition);
    if (!hasItems && !hasLegacy) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Return condition is required for rented equipment",
        path: ["items"],
      });
    }
  });
