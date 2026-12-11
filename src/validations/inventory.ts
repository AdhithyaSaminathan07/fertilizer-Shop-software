import { z } from "zod";

export const stockAdjustmentReasonEnum = z.enum([
  "OPENING_STOCK",
  "PHYSICAL_CORRECTION",
  "DAMAGED_GOODS",
  "EXPIRED_GOODS",
  "STOCK_LOSS",
  "DATA_CORRECTION",
  "OTHER",
]);

export const stockAdjustmentTypeEnum = z.enum(["INCREASE", "DECREASE"]);

export const stockAdjustmentInputSchema = z.object({
  productId: z.string().min(1, "Product is required"),
  batchId: z.string().optional(),
  type: stockAdjustmentTypeEnum,
  adjustmentQuantity: z.number().positive("Adjustment quantity must be greater than 0"),
  reason: stockAdjustmentReasonEnum,
  explanation: z
    .string()
    .trim()
    .min(5, "A detailed explanation (at least 5 characters) is mandatory for financial and stock audits")
    .max(500, "Explanation cannot exceed 500 characters"),
});

export const openingStockInputSchema = z
  .object({
    productId: z.string().regex(/^[0-9a-fA-F]{24}$/, "Valid active catalogue product is required"),
    quantity: z.number().positive("Quantity must be greater than 0"),
    unit: z
      .enum(["BAGS", "KG", "G", "L", "ML", "PIECES", "BOXES", "BOTTLES", "CANS", "PACKETS"])
      .optional(),
    batchNumber: z
      .string()
      .trim()
      .min(1, "Batch number is required")
      .max(50, "Batch number cannot exceed 50 characters")
      .transform((v) => v.toUpperCase()),
    manufacturingDate: z
      .string()
      .refine((val) => !val || !isNaN(Date.parse(val)), { message: "Valid manufacturing date is required" })
      .optional()
      .or(z.literal("")),
    expiryDate: z
      .string()
      .refine((val) => !val || !isNaN(Date.parse(val)), { message: "Valid expiry date is required" })
      .optional()
      .or(z.literal("")),
    unitCost: z.number().min(0, "Purchase cost cannot be negative").optional(),
    reason: z
      .enum(["OPENING_STOCK", "PHYSICAL_CORRECTION", "DATA_CORRECTION", "OTHER"])
      .default("OPENING_STOCK"),
    explanation: z.string().trim().max(500, "Explanation cannot exceed 500 characters").optional(),
    idempotencyKey: z.string().trim().max(128).optional(),
  })
  .refine(
    (data) => {
      if (data.manufacturingDate && data.expiryDate) {
        return new Date(data.manufacturingDate) <= new Date(data.expiryDate);
      }
      return true;
    },
    {
      message: "Expiry date must be on or after manufacturing date",
      path: ["expiryDate"],
    }
  );

export const reorderSettingsInputSchema = z.object({
  productId: z.string().min(1, "Product is required"),
  minStockThreshold: z.number().min(0, "Minimum threshold cannot be negative"),
  preferredReorderQty: z.number().min(0, "Preferred reorder quantity cannot be negative").optional(),
});

export const stockCountCreateSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(150),
  notes: z.string().trim().max(500).optional(),
  categoryIds: z.array(z.string()).optional(),
});

export const stockCountUpdateSchema = z.object({
  title: z.string().trim().min(3).max(150).optional(),
  notes: z.string().trim().max(500).optional(),
  items: z.array(
    z.object({
      productId: z.string().min(1),
      countedStock: z.number().min(0, "Counted stock cannot be negative"),
      notes: z.string().trim().max(250).optional(),
    })
  ),
});

export const stockCountApprovalSchema = z.object({
  approvalNotes: z.string().trim().max(500).optional(),
});

export const inventoryFilterQuerySchema = z.object({
  categoryId: z.string().optional(),
  search: z.string().optional(),
  stockStatus: z.enum(["ALL", "IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK"]).optional().default("ALL"),
  expiryBucket: z
    .enum(["ALL", "EXPIRED", "EXPIRING_7D", "EXPIRING_30D", "EXPIRING_60D", "EXPIRING_LATER"])
    .optional()
    .default("ALL"),
  page: z.number().int().positive().default(1),
  limit: z.number().int().min(1).max(200).default(50),
});

export const inventoryAddProductSchema = z.object({
  name: z
    .string()
    .min(2, "Product name must be at least 2 characters")
    .max(150, "Product name cannot exceed 150 characters")
    .trim(),
  brand: z
    .string()
    .max(100, "Brand cannot exceed 100 characters")
    .trim()
    .optional()
    .or(z.literal(""))
    .transform((val) => (val && val.trim() ? val.trim() : "General")),
  categoryId: z.string().regex(/^[0-9a-fA-F]{24}$/, "Valid category selection is required"),
  primaryUnit: z.enum(["BAGS", "KG", "G", "L", "ML", "PIECES", "BOXES", "BOTTLES", "CANS", "PACKETS"]),
  sku: z
    .string()
    .max(50, "SKU cannot exceed 50 characters")
    .trim()
    .toUpperCase()
    .optional()
    .or(z.literal("")),
  purchasePrice: z.number().min(0, "Purchase price cannot be negative").default(0),
  sellingPrice: z.number().min(0, "Selling price cannot be negative"),
  initialQuantity: z.number().positive("Initial stock quantity must be greater than 0"),
  batchNumber: z
    .string()
    .trim()
    .max(50, "Batch number cannot exceed 50 characters")
    .optional()
    .or(z.literal(""))
    .transform((v) => (v && v.trim() ? v.trim().toUpperCase() : undefined)),
  expiryDate: z
    .string()
    .refine((val) => !val || !isNaN(Date.parse(val)), { message: "Valid expiry date is required" })
    .optional()
    .or(z.literal("")),
  idempotencyKey: z.string().trim().max(128).optional(),
});

export type InventoryAddProductInput = z.infer<typeof inventoryAddProductSchema>;

