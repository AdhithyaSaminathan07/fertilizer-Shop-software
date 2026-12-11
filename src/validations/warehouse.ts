import { z } from "zod";

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

export const createLocationSchema = z.object({
  name: z.string().trim().min(2, "Location name must be at least 2 characters").max(120),
  code: z
    .string()
    .trim()
    .min(2, "Location code must be at least 2 characters")
    .max(30)
    .transform((v) => v.toUpperCase().replace(/\s+/g, "-")),
  type: z.enum(["RETAIL", "WAREHOUSE"]).default("WAREHOUSE"),
  address: z.string().trim().max(300).optional(),
  contactPerson: z.string().trim().max(100).optional(),
  contactNumber: z.string().trim().max(20).optional(),
  capacity: z.number().min(0, "Capacity cannot be negative").optional(),
  capacityUnit: z.string().trim().max(30).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const updateLocationSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  address: z.string().trim().max(300).optional(),
  contactPerson: z.string().trim().max(100).optional(),
  contactNumber: z.string().trim().max(20).optional(),
  capacity: z.number().min(0).optional(),
  capacityUnit: z.string().trim().max(30).optional(),
  notes: z.string().trim().max(500).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

export const createTransferSchema = z
  .object({
    sourceLocationId: z.string().regex(objectIdRegex, "Valid source location is required"),
    destinationLocationId: z
      .string()
      .regex(objectIdRegex, "Valid destination location is required"),
    transferDate: z.string().optional(),
    notes: z.string().trim().max(500).optional(),
    items: z
      .array(
        z.object({
          productId: z.string().regex(objectIdRegex, "Valid product is required"),
          batchId: z.string().regex(objectIdRegex, "Valid batch is required"),
          requestedQty: z.number().finite().positive("Requested quantity must be greater than 0"),
        })
      )
      .min(1, "At least one transfer item is required")
      .refine(
        (items) => new Set(items.map((i) => i.batchId)).size === items.length,
        { message: "Duplicate batchId entries are not allowed in a single transfer" }
      ),
  })
  .refine((d) => d.sourceLocationId !== d.destinationLocationId, {
    message: "Source and destination locations must be different",
    path: ["destinationLocationId"],
  });

export const dispatchTransferSchema = z.object({
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        batchId: z.string().regex(objectIdRegex, "Valid batchId is required"),
        dispatchedQty: z.number().finite().positive("Dispatched quantity must be greater than 0"),
      })
    )
    .refine(
      (items) => new Set(items.map((i) => i.batchId)).size === items.length,
      { message: "Duplicate batchId entries are not allowed in dispatch items" }
    )
    .optional(),
});

export const receiveTransferSchema = z.object({
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        batchId: z.string().regex(objectIdRegex, "Valid batchId is required"),
        receivedQty: z.number().finite().min(0, "Received quantity cannot be negative"),
        discrepancyType: z.enum(["NONE", "SHORTAGE", "EXCESS", "DAMAGED"]).optional(),
        discrepancyNotes: z.string().trim().max(300).optional(),
      })
    )
    .min(1, "At least one item receipt confirmation is required")
    .refine(
      (items) => new Set(items.map((i) => i.batchId)).size === items.length,
      { message: "Duplicate batchId entries are not allowed in receipt items" }
    ),
});

export const resolveDiscrepancySchema = z.object({
  batchId: z.string().regex(objectIdRegex, "Valid batchId is required"),
  resolutionNotes: z.string().trim().min(3, "Resolution notes are required").max(500),
  writeOffShortage: z.boolean().optional().default(true),
});

export const cancelTransferSchema = z.object({
  reason: z.string().trim().min(3, "Cancellation reason must be at least 3 characters").max(500),
});

export const createWarehouseAuditSchema = z.object({
  locationId: z.string().regex(objectIdRegex, "Valid locationId is required"),
  title: z.string().trim().min(2).max(150).optional().default("Warehouse Stock Audit"),
  notes: z.string().trim().max(500).optional(),
});

export const updateWarehouseAuditSchema = z.object({
  action: z.enum(["save", "submit", "approve", "reject"]),
  sessionId: z.string().regex(objectIdRegex, "Valid sessionId is required"),
  notes: z.string().trim().max(500).optional(),
  approvalNotes: z.string().trim().max(500).optional(),
  rejectionReason: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().regex(objectIdRegex, "Valid productId is required"),
        batchId: z.string().regex(objectIdRegex, "Valid batchId is required").optional(),
        countedStock: z.number().finite().min(0, "Counted stock cannot be negative"),
        notes: z.string().trim().max(300).optional(),
      })
    )
    .optional(),
});

const locationSetupItemSchema = z.object({
  name: z.string().trim().min(2, "Location name must be at least 2 characters").max(120),
  code: z
    .string()
    .trim()
    .min(2, "Location code must be at least 2 characters")
    .max(30)
    .transform((v) => v.toUpperCase().replace(/\s+/g, "-")),
  address: z.string().trim().max(300).optional(),
  contactPerson: z.string().trim().max(100).optional(),
  contactNumber: z.string().trim().max(20).optional(),
});

export const initializeLocationsSchema = z.object({
  action: z.literal("initialize_locations"),
  retailLocation: locationSetupItemSchema,
  warehouses: z
    .array(locationSetupItemSchema)
    .min(1, "At least one warehouse location is required"),
});

export const allocateStockMigrationSchema = z.object({
  action: z.literal("allocate_stock"),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
  allocations: z
    .array(
      z.object({
        batchId: z.string().regex(objectIdRegex, "Valid batchId is required"),
        targetLocationId: z.string().regex(objectIdRegex, "Valid targetLocationId is required"),
        quantity: z.number().finite("Quantity must be finite").positive("Allocation quantity must be greater than 0"),
      })
    )
    .min(1, "At least one stock allocation mapping is required"),
});

