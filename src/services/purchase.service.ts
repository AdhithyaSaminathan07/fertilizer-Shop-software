import mongoose from "mongoose";
import crypto from "crypto";
import { connectDB } from "@/lib/db";
import { getNextFormattedNumber, getYearMonthPrefix } from "@/lib/counter";
import { Purchase, type IPurchaseDocument } from "@/models/purchase";
import { Supplier } from "@/models/supplier";
import { Product } from "@/models/product";
import { Category } from "@/models/category";
import { Batch, IBatchDocument } from "@/models/batch";
import { StockLocation } from "@/models/stock-location";
import {
  adjustLocationStock,
  getRetailLocation,
  isMultiLocationConfigured,
} from "@/services/warehouse-stock.service";
import { SupplierPayment } from "@/models/supplier-payment";
import {
  absorbSupplierAdvanceWithProvenance,
  generatePaymentNumber,
} from "@/services/supplier-payment.service";
import { logAuditEvent } from "@/lib/auth";
import type {
  IPurchase,
  IPurchaseItem,
  IPurchaseReceipt,
  PurchaseFilterParams,
  PurchaseStatus,
  PurchaseSupplierSnapshot,
  PurchaseProductSnapshot,
} from "@/types/purchase";
import type {
  CreatePurchaseInput,
  UpdatePurchaseDraftInput,
  AmendPurchaseInput,
  ConfirmInwardInput,
} from "@/validations/purchase";

export interface ActorContext {
  id: string;
  name: string;
  ip?: string;
}

/**
 * High-precision two-decimal rounding (half-up)
 */
export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

/**
 * Calculates item financial values with exact 2-decimal precision
 */
export function calculateItemLineValues(
  orderedQty: number,
  unitPurchasePrice: number,
  discountAmount: number = 0,
  taxRate: number = 0
): {
  gross: number;
  discount: number;
  taxable: number;
  tax: number;
  lineTotal: number;
} {
  const gross = round2(orderedQty * unitPurchasePrice);
  const discount = Math.min(gross, round2(discountAmount || 0));
  const taxable = round2(gross - discount);
  const tax = round2(taxable * ((taxRate || 0) / 100));
  const lineTotal = round2(taxable + tax);
  return { gross, discount, taxable, tax, lineTotal };
}

/**
 * Generates collision-proof SKU for newly saved catalogue products
 */
export async function generateAutoSku(session?: mongoose.ClientSession): Promise<string> {
  let collision = true;
  let finalSku = "";
  while (collision) {
    const timePart = Date.now().toString(36).toUpperCase();
    const randHex = crypto.randomBytes(3).toString("hex").toUpperCase();
    finalSku = `KASI-PRD-${timePart}-${randHex}`;
    let q = Product.findOne({ sku: finalSku });
    if (session) q = q.session(session);
    const existing = await q;
    if (!existing) {
      collision = false;
    }
  }
  return finalSku;
}

/**
 * Searches for duplicate active catalogue product by name & brand (case-insensitive)
 */
export async function findDuplicateCatalogueProduct(
  name: string,
  brand?: string,
  session?: mongoose.ClientSession
) {
  const escapedName = name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const query: any = {
    name: { $regex: `^${escapedName}$`, $options: "i" },
    status: { $ne: "ARCHIVED" },
  };
  if (brand && brand.trim() && brand.trim().toLowerCase() !== "generic") {
    const escapedBrand = brand.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    query.brand = { $regex: `^${escapedBrand}$`, $options: "i" };
  }
  let q = Product.findOne(query);
  if (session) q = q.session(session);
  return q;
}

/**
 * Resolves an active category ID or falls back to first active category
 */
export async function resolveActiveCategoryId(
  manualCategoryId?: string,
  session?: mongoose.ClientSession
): Promise<mongoose.Types.ObjectId> {
  if (manualCategoryId && mongoose.Types.ObjectId.isValid(manualCategoryId)) {
    let catQuery = Category.findById(manualCategoryId);
    if (session) catQuery = catQuery.session(session);
    const cat = await catQuery;
    if (cat && cat.status === "ACTIVE") {
      return cat._id;
    }
  }
  let fallbackQuery = Category.findOne({ status: "ACTIVE" });
  if (session) fallbackQuery = fallbackQuery.session(session);
  let fallback = await fallbackQuery;
  if (!fallback) {
    const [created] = await Category.create(
      [
        {
          name: "General Agri Products",
          slug: "general-agri-products",
          description: "Default category for manually entered purchase items",
          status: "ACTIVE",
        },
      ],
      session ? { session } : {}
    );
    return created._id;
  }
  return fallback._id;
}

/**
 * Generates sequential collision-proof purchase bill number (PUR-YYYYMM-XXXX)
 */
export async function generatePurchaseNumber(): Promise<string> {
  const prefix = getYearMonthPrefix("PUR");
  return getNextFormattedNumber({
    prefix,
    findMaxExistingSeq: async () => {
      const lastPurchase = await Purchase.findOne(
        { purchaseNumber: { $regex: `^${prefix}` } },
        { purchaseNumber: 1 }
      )
        .sort({ purchaseNumber: -1 })
        .lean();
      if (!lastPurchase?.purchaseNumber) return 0;
      const parts = lastPurchase.purchaseNumber.split("-");
      const lastSeq = parseInt(parts[parts.length - 1], 10);
      return isNaN(lastSeq) ? 0 : lastSeq;
    },
  });
}

/**
 * List purchases in Purchase Register with filters and KPI stats
 */
export async function listPurchases(params: PurchaseFilterParams): Promise<{
  purchases: IPurchase[];
  totalCount: number;
  page: number;
  limit: number;
  totalPages: number;
  stats: {
    totalCount: number;
    totalGrossAmount: number;
    totalPaidAmount: number;
    totalOutstandingAmount: number;
    pendingReceiptCount: number;
    partiallyReceivedCount: number;
    receivedCount: number;
    draftCount: number;
    cancelledCount: number;
  };
}> {
  await connectDB();

  const query: any = {};

  if (params.search && params.search.trim()) {
    const term = params.search.trim();
    query.$or = [
      { purchaseNumber: { $regex: term, $options: "i" } },
      { supplierInvoiceNumber: { $regex: term, $options: "i" } },
      { "supplierSnapshot.name": { $regex: term, $options: "i" } },
    ];
  }

  if (params.supplierId) {
    query.supplierId = new mongoose.Types.ObjectId(params.supplierId);
  }

  if (params.status && params.status !== ("ALL" as any)) {
    query.status = params.status;
  }

  if (params.paymentStatus) {
    query.paymentStatus = params.paymentStatus;
  }

  if (params.startDate || params.endDate) {
    query.purchaseDate = {};
    if (params.startDate) {
      const s = params.startDate.trim();
      query.purchaseDate.$gte = /^\d{4}-\d{2}-\d{2}$/.test(s)
        ? new Date(`${s}T00:00:00.000+05:30`)
        : new Date(s);
    }
    if (params.endDate) {
      const e = params.endDate.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(e)) {
        query.purchaseDate.$lte = new Date(`${e}T23:59:59.999+05:30`);
      } else {
        const end = new Date(e);
        end.setHours(23, 59, 59, 999);
        query.purchaseDate.$lte = end;
      }
    }
  }

  const page = Math.max(1, params.page || 1);
  const limit = Math.max(1, Math.min(100, params.limit || 20));
  const skip = (page - 1) * limit;

  const sortField = params.sortBy || "createdAt";
  const sortDirection = params.sortOrder === "asc" ? 1 : -1;
  const sortOptions: Record<string, 1 | -1> = { [sortField]: sortDirection };

  const [docs, totalCount, statsAgg] = await Promise.all([
    Purchase.find(query).sort(sortOptions).skip(skip).limit(limit).lean(),
    Purchase.countDocuments(query),
    Purchase.aggregate([
      { $match: query },
      {
        $group: {
          _id: null,
          totalCount: { $sum: 1 },
          totalGrossAmount: { $sum: "$grandTotal" },
          totalPaidAmount: { $sum: "$amountPaid" },
          totalOutstandingAmount: { $sum: "$outstandingAmount" },
          pendingReceiptCount: {
            $sum: { $cond: [{ $eq: ["$status", "PENDING_RECEIPT"] }, 1, 0] },
          },
          partiallyReceivedCount: {
            $sum: { $cond: [{ $eq: ["$status", "PARTIALLY_RECEIVED"] }, 1, 0] },
          },
          receivedCount: {
            $sum: { $cond: [{ $eq: ["$status", "RECEIVED"] }, 1, 0] },
          },
          draftCount: {
            $sum: { $cond: [{ $eq: ["$status", "DRAFT"] }, 1, 0] },
          },
          cancelledCount: {
            $sum: { $cond: [{ $eq: ["$status", "CANCELLED"] }, 1, 0] },
          },
        },
      },
    ]),
  ]);

  const defaultStats = {
    totalCount: 0,
    totalGrossAmount: 0,
    totalPaidAmount: 0,
    totalOutstandingAmount: 0,
    pendingReceiptCount: 0,
    partiallyReceivedCount: 0,
    receivedCount: 0,
    draftCount: 0,
    cancelledCount: 0,
  };

  const stats = statsAgg.length > 0 ? { ...defaultStats, ...statsAgg[0] } : defaultStats;
  delete (stats as any)._id;

  const purchases: IPurchase[] = docs.map((doc: any) => ({
    ...doc,
    id: doc._id.toString(),
    _id: doc._id.toString(),
    supplierId: doc.supplierId.toString(),
    createdById: doc.createdById?.toString(),
    updatedById: doc.updatedById?.toString(),
    items: doc.items.map((it: any) => ({
      ...it,
      id: it._id?.toString(),
      _id: it._id?.toString(),
      productId: it.productId ? it.productId.toString() : undefined,
    })),
  }));

  return {
    purchases,
    totalCount,
    page,
    limit,
    totalPages: Math.ceil(totalCount / limit) || 1,
    stats: {
      ...stats,
      totalGrossAmount: round2(stats.totalGrossAmount),
      totalPaidAmount: round2(stats.totalPaidAmount),
      totalOutstandingAmount: round2(stats.totalOutstandingAmount),
    },
  };
}

/**
 * Get purchase bill by ID
 */
export async function getPurchaseById(id: string): Promise<IPurchase> {
  await connectDB();

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new Error("Invalid purchase order ID format");
  }

  const doc = await Purchase.findById(id).lean();
  if (!doc) {
    throw new Error("Purchase order not found");
  }

  return ({
    ...doc,
    id: (doc as any)._id.toString(),
    _id: (doc as any)._id.toString(),
    supplierId: doc.supplierId.toString(),
    createdById: doc.createdById?.toString(),
    updatedById: doc.updatedById?.toString(),
    items: doc.items.map((it: any) => ({
      ...it,
      id: it._id?.toString(),
      _id: it._id?.toString(),
      productId: it.productId ? it.productId.toString() : undefined,
    })),
  } as unknown) as IPurchase;
}

/**
 * Creates an actual Purchase Bill in Purchase Register
 * Supports optional upfront payment and optional immediate stock inward
 */
export async function createPurchase(
  input: CreatePurchaseInput,
  actor: ActorContext
): Promise<IPurchase> {
  await connectDB();

  // 1. Validate Supplier
  const supplier = await Supplier.findById(input.supplierId);
  if (!supplier) {
    throw new Error("Selected supplier does not exist");
  }
  if (supplier.status !== "ACTIVE") {
    throw new Error(`Supplier '${supplier.name}' is ${supplier.status.toLowerCase()} and cannot accept new purchases`);
  }

  // 2. Check compound unique index: supplierId + supplierInvoiceNumber
  const existingInvoice = await Purchase.findOne({
    supplierId: supplier._id,
    supplierInvoiceNumber: input.supplierInvoiceNumber.trim(),
  });
  if (existingInvoice) {
    throw new Error(
      `An invoice with number '${input.supplierInvoiceNumber}' already exists for supplier '${supplier.name}'.`
    );
  }

  // 3. Prepare Supplier Snapshot
  const supplierSnapshot: PurchaseSupplierSnapshot = {
    name: supplier.name,
    contactPerson: supplier.contactPerson || undefined,
    phone: supplier.phone,
    email: supplier.email || undefined,
    gstin: supplier.gstin || undefined,
    address: supplier.address
      ? {
          street: supplier.address.street,
          city: supplier.address.city,
          state: supplier.address.state,
          pincode: supplier.address.pincode,
        }
      : undefined,
  };

  // 4. Validate and build line items
  let subtotal = 0;
  let totalDiscount = 0;
  let totalTax = 0;
  let grandTotal = 0;

  const items: any[] = [];

  for (const itemInput of input.items) {
    // Validate batch quantities if batches are provided
    if (itemInput.batches && itemInput.batches.length > 0) {
      const batchSum = itemInput.batches.reduce((sum, b) => sum + b.quantity, 0);
      if (round2(batchSum) !== round2(itemInput.orderedQty)) {
        const prodName = itemInput.isManualProduct
          ? itemInput.manualProductName || "Manual Product"
          : "selected product";
        throw new Error(
          `Sum of batch quantities (${batchSum}) must equal ordered quantity (${itemInput.orderedQty}) for product '${prodName}'`
        );
      }
    }

    const calc = calculateItemLineValues(
      itemInput.orderedQty,
      itemInput.unitPurchasePrice,
      itemInput.discountAmount || 0,
      itemInput.taxRate || 0
    );

    let productId: mongoose.Types.ObjectId | undefined = undefined;
    let productSnapshot: PurchaseProductSnapshot;
    let unit: string = "BAGS";

    if (itemInput.isManualProduct) {
      const manualName = (itemInput.manualProductName || "").trim();
      const manualBrand = (itemInput.manualBrand || "").trim() || "Generic";
      const manualUnit = (itemInput.manualUnit || "").trim() || "BAGS";
      unit = manualUnit;

      productSnapshot = {
        name: manualName,
        sku: undefined,
        brand: manualBrand,
        primaryUnit: manualUnit,
        barcode: undefined,
      };

      if (itemInput.saveToCatalogue) {
        // If not receiveNow, check duplicate or create catalog product now with 0 stock
        // (if receiveNow is true, creation happens inside createAndInwardPurchaseAtomic transaction)
        if (!input.receiveNow) {
          const duplicate = await findDuplicateCatalogueProduct(manualName, manualBrand);
          if (duplicate) {
            productId = duplicate._id as mongoose.Types.ObjectId;
            productSnapshot.sku = duplicate.sku || undefined;
            productSnapshot.brand = duplicate.brand;
            productSnapshot.primaryUnit = duplicate.primaryUnit;
          } else {
            const autoSku = await generateAutoSku();
            const catId = await resolveActiveCategoryId(itemInput.manualCategoryId);
            const [newProd] = await Product.create([
              {
                name: manualName,
                sku: autoSku,
                brand: manualBrand,
                categoryId: catId,
                primaryUnit: manualUnit as any,
                purchasePrice: round2(itemInput.unitPurchasePrice),
                sellingPrice: round2(itemInput.manualSellingPrice || itemInput.unitPurchasePrice),
                minStockThreshold: 10,
                status: "ACTIVE",
                currentStock: 0,
              },
            ]);
            productId = newProd._id as mongoose.Types.ObjectId;
            productSnapshot.sku = autoSku;
          }
        }
      }
    } else {
      const product = await Product.findById(itemInput.productId);
      if (!product) {
        throw new Error(`Product with ID '${itemInput.productId}' not found`);
      }
      if (product.status !== "ACTIVE") {
        throw new Error(`Product '${product.name}' is not ACTIVE`);
      }
      productId = product._id as mongoose.Types.ObjectId;
      unit = product.primaryUnit;
      productSnapshot = {
        name: product.name,
        sku: product.sku || undefined,
        brand: product.brand,
        primaryUnit: product.primaryUnit,
        barcode: product.barcode || undefined,
      };
    }

    // Validate and capture preferred destination (if provided) only for stock-tracked items
    let itemPrefLoc: any = null;
    if (itemInput.destinationLocationId && (!itemInput.isManualProduct || itemInput.saveToCatalogue)) {
      itemPrefLoc = await validateActiveDestinationLocation(itemInput.destinationLocationId);
    }

    items.push({
      productId,
      isManualProduct: Boolean(itemInput.isManualProduct),
      saveToCatalogue: Boolean(itemInput.saveToCatalogue),
      productSnapshot,
      orderedQty: itemInput.orderedQty,
      receivedQty: 0,
      unit,
      unitPurchasePrice: round2(itemInput.unitPurchasePrice),
      discountAmount: calc.discount,
      taxRate: round2(itemInput.taxRate || 0),
      taxAmount: calc.tax,
      lineTotal: calc.lineTotal,
      recognizedValue: 0,
      preferredDestinationLocationId: itemPrefLoc?._id,
      preferredDestinationLocationName: itemPrefLoc?.name,
      destinationLocationId: itemInput.destinationLocationId || undefined,
      destinationSplits: itemInput.destinationSplits || undefined,
      batches: itemInput.batches || [],
    });

    subtotal = round2(subtotal + calc.taxable);
    totalDiscount = round2(totalDiscount + calc.discount);
    totalTax = round2(totalTax + calc.tax);
    grandTotal = round2(grandTotal + calc.lineTotal);
  }

  const purchaseNumber = await generatePurchaseNumber();
  const amountPaid = round2(input.amountPaid || 0);

  // If immediate stock inward is requested upon bill creation
  if (input.receiveNow) {
    return createAndInwardPurchaseAtomic(
      {
        purchaseNumber,
        supplier,
        supplierSnapshot,
        supplierInvoiceNumber: input.supplierInvoiceNumber.trim(),
        supplierInvoiceDate: new Date(input.supplierInvoiceDate),
        purchaseDate: input.purchaseDate ? new Date(input.purchaseDate) : new Date(),
        items,
        subtotal,
        totalDiscount,
        totalTax,
        grandTotal,
        amountPaid,
        paymentMethod: input.paymentMethod || undefined,
        paymentReference: input.paymentReference?.trim() || undefined,
        destinationLocationId: input.destinationLocationId || undefined,
        notes: input.notes?.trim(),
      },
      actor
    );
  }

  // Normal Purchase Bill Entry (Pending Receipt / Draft)
  const initialStatus: PurchaseStatus = input.status === "DRAFT" ? "DRAFT" : "PENDING_RECEIPT";
  let purchasePrefLoc: any = null;
  if (input.destinationLocationId) {
    purchasePrefLoc = await validateActiveDestinationLocation(input.destinationLocationId);
  }

  const purchase = new Purchase({
    purchaseNumber,
    supplierId: supplier._id,
    supplierSnapshot,
    supplierInvoiceNumber: input.supplierInvoiceNumber.trim(),
    supplierInvoiceDate: new Date(input.supplierInvoiceDate),
    purchaseDate: input.purchaseDate ? new Date(input.purchaseDate) : new Date(),
    items,
    subtotal,
    discountAmount: totalDiscount,
    taxAmount: totalTax,
    grandTotal,
    receivedQty: 0,
    recognizedInvoiceValue: 0,
    amountPaid,
    paymentMethod: input.paymentMethod || undefined,
    paymentReference: input.paymentReference?.trim() || undefined,
    preferredDestinationLocationId: purchasePrefLoc?._id,
    preferredDestinationLocationName: purchasePrefLoc?.name,
    outstandingAmount: 0, // Zero financial liability recognized until goods are inwarded!
    paymentStatus: amountPaid > 0 ? "PARTIALLY_PAID" : "UNPAID",
    status: initialStatus,
    receipts: [],
    amendments: [],
    notes: input.notes?.trim() || undefined,
    createdById: new mongoose.Types.ObjectId(actor.id),
  });

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await purchase.save({ session });

      await logAuditEvent({
        action: "PURCHASE_CREATED" as any,
        userId: actor.id,
        userName: actor.name,
        ipAddress: actor.ip,
        details: {
          purchaseId: purchase._id.toString(),
          purchaseNumber: purchase.purchaseNumber,
          supplierId: supplier._id.toString(),
          supplierName: supplier.name,
          grandTotal,
          amountPaid,
          status: initialStatus,
        },
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  return getPurchaseById(purchase._id.toString());
}

/**
 * Computes a deterministic SHA-256 hash of an inward confirmation payload for idempotency verification
 */
function computeInwardPayloadHash(input: ConfirmInwardInput): string {
  const canonical = {
    notes: (input.notes || "").trim(),
    destinationLocationId: input.destinationLocationId || "",
    items: (input.items || []).map((it) => ({
      itemId: it.itemId || "",
      productId: it.productId || "",
      receivedQty: round2(it.receivedQty),
      destinationLocationId: it.destinationLocationId || "",
      destinationSplits: (it.destinationSplits || []).map((s) => ({
        destinationLocationId: s.destinationLocationId,
        quantity: round2(s.quantity),
      })),
      batches: (it.batches || []).map((b) => ({
        batchNumber: b.batchNumber.toUpperCase().trim(),
        manufacturingDate: b.manufacturingDate ? new Date(b.manufacturingDate).toISOString() : "",
        expiryDate: b.expiryDate ? new Date(b.expiryDate).toISOString() : "",
        quantity: round2(b.quantity),
      })),
    })),
  };
  return crypto.createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

async function validateActiveDestinationLocation(
  locationId: string,
  session?: mongoose.ClientSession
) {
  if (!mongoose.Types.ObjectId.isValid(locationId)) {
    throw new Error("Invalid destination location ID.");
  }
  const loc = await StockLocation.findById(locationId).session(session || null);
  if (!loc || loc.status !== "ACTIVE") {
    throw new Error("Selected destination location is missing or inactive.");
  }
  if (loc.type !== "RETAIL" && loc.type !== "WAREHOUSE") {
    throw new Error("Selected location has an invalid type for stock inward.");
  }
  return loc;
}

async function resolveDestinationAllocations(params: {
  expectedQty: number;
  itemSplits?: Array<{ destinationLocationId: string; quantity: number }>;
  itemLocationId?: string;
  defaultLocationId?: string;
  multiLoc: boolean;
  session: mongoose.ClientSession;
}): Promise<Array<{ loc: any; quantity: number }>> {
  if (!params.multiLoc) return [];

  if (params.itemSplits && params.itemSplits.length > 0) {
    let splitSum = 0;
    const resolved: Array<{ loc: any; quantity: number }> = [];
    for (const split of params.itemSplits) {
      const qty = round2(split.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error("Each split destination quantity must be greater than zero.");
      }
      const loc = await validateActiveDestinationLocation(
        split.destinationLocationId,
        params.session
      );
      resolved.push({ loc, quantity: qty });
      splitSum = round2(splitSum + qty);
    }
    if (Math.abs(splitSum - round2(params.expectedQty)) > 0.001) {
      throw new Error(
        `Sum of split destination quantities (${splitSum}) must equal received quantity (${round2(
          params.expectedQty
        )}).`
      );
    }
    return resolved;
  }

  const singleId = params.itemLocationId || params.defaultLocationId;
  if (!singleId) {
    throw new Error(
      "An active destination (Retail Inventory or Warehouse) is required for stock inward."
    );
  }
  const singleLoc = await validateActiveDestinationLocation(singleId, params.session);
  return [{ loc: singleLoc, quantity: round2(params.expectedQty) }];
}

async function applyBatchesAcrossAllocations(params: {
  productId: mongoose.Types.ObjectId | string;
  batches: Array<{
    batchNumber: string;
    manufacturingDate?: string | Date;
    expiryDate?: string | Date;
    quantity: number;
  }>;
  allocations: Array<{ loc: any; quantity: number }>;
  unitPurchasePrice: number;
  unit: string;
  session: mongoose.ClientSession;
}) {
  // Distribute batch quantities sequentially across destination allocations
  const batchQueues = params.batches.map((b) => ({
    ...b,
    remaining: round2(b.quantity),
  }));

  for (const alloc of params.allocations) {
    let need = round2(alloc.quantity);
    for (const bq of batchQueues) {
      if (need <= 0.0001) break;
      if (bq.remaining <= 0.0001) continue;
      const take = round2(Math.min(need, bq.remaining));
      const batch = await upsertPurchaseBatch(
        params.productId,
        {
          batchNumber: bq.batchNumber,
          manufacturingDate: bq.manufacturingDate,
          expiryDate: bq.expiryDate,
          quantity: take,
        },
        params.unitPurchasePrice,
        params.session,
        true
      );
      await adjustLocationStock({
        locationId: alloc.loc._id,
        productId: params.productId,
        batchId: batch._id,
        deltaAvailable: take,
        unit: params.unit,
        session: params.session,
      });
      bq.remaining = round2(bq.remaining - take);
      need = round2(need - take);
    }
  }
}

/**
 * Shared atomic batch upsert helper for purchase inward (immediate & subsequent).
 * Reactivates DEPLETED batches when valid stock is added, and never reactivates expired batches.
 */
async function upsertPurchaseBatch(
  productId: mongoose.Types.ObjectId | string,
  b: {
    batchNumber: string;
    manufacturingDate?: string | Date;
    expiryDate?: string | Date;
    quantity: number;
  },
  unitPurchasePrice: number,
  session: mongoose.ClientSession,
  skipQuantityIncrement = false
): Promise<IBatchDocument> {
  const normalizedBatchNumber = b.batchNumber.toUpperCase().trim();
  const now = new Date();
  const existingBatch = await Batch.findOne({
    productId,
    batchNumber: normalizedBatchNumber,
  }).session(session);

  if (existingBatch) {
    if (
      existingBatch.status === "EXPIRED" ||
      (existingBatch.expiryDate && new Date(existingBatch.expiryDate) < now)
    ) {
      throw new Error(
        `Cannot inward stock into expired batch '${normalizedBatchNumber}'. Please use a new batch number.`
      );
    }

    if (
      b.expiryDate &&
      existingBatch.expiryDate &&
      new Date(b.expiryDate).toISOString() !== new Date(existingBatch.expiryDate).toISOString()
    ) {
      throw new Error(
        `Conflicting expiry date for existing batch '${normalizedBatchNumber}'. Existing: ${existingBatch.expiryDate.toISOString()}, Provided: ${new Date(
          b.expiryDate
        ).toISOString()}`
      );
    }

    if (!skipQuantityIncrement) {
      existingBatch.quantity = round2(existingBatch.quantity + b.quantity);
    }
    if (existingBatch.status === "DEPLETED") {
      existingBatch.status = "ACTIVE";
    }
    await existingBatch.save({ session });
    return existingBatch;
  } else {
    const parsedExpiry = b.expiryDate ? new Date(b.expiryDate) : undefined;
    const isAlreadyExpired = parsedExpiry ? parsedExpiry < now : false;

    const [createdBatch] = await Batch.create(
      [
        {
          productId,
          batchNumber: normalizedBatchNumber,
          manufacturingDate: b.manufacturingDate ? new Date(b.manufacturingDate) : undefined,
          expiryDate: parsedExpiry,
          quantity: skipQuantityIncrement ? 0 : round2(b.quantity),
          purchasePrice: unitPurchasePrice,
          status: isAlreadyExpired ? "EXPIRED" : "ACTIVE",
        },
      ],
      { session }
    );
    return createdBatch;
  }
}

/**
 * Atomic helper to create and inward purchase simultaneously in a native MongoDB transaction
 */
async function createAndInwardPurchaseAtomic(
  params: {
    purchaseNumber: string;
    supplier: any;
    supplierSnapshot: PurchaseSupplierSnapshot;
    supplierInvoiceNumber: string;
    supplierInvoiceDate: Date;
    purchaseDate: Date;
    items: any[];
    subtotal: number;
    totalDiscount: number;
    totalTax: number;
    grandTotal: number;
    amountPaid: number;
    paymentMethod?: string;
    paymentReference?: string;
    destinationLocationId?: string;
    notes?: string;
  },
  actor: ActorContext
): Promise<IPurchase> {
  const session = await mongoose.startSession();

  let createdPurchaseId: string = "";

  try {
    await session.withTransaction(async () => {
      const receiptItems: any[] = [];
      let totalReceivedQty = 0;

      const multiLoc = await isMultiLocationConfigured(session);
      if (multiLoc && params.destinationLocationId) {
        await validateActiveDestinationLocation(params.destinationLocationId, session);
      }

      for (const item of params.items) {
        item.receivedQty = item.orderedQty;
        item.recognizedValue = item.lineTotal;
        totalReceivedQty += item.orderedQty;

        // If item is a manual product requested to be saved to catalogue and not yet created
        if (item.isManualProduct && item.saveToCatalogue && !item.productId) {
          const duplicate = await findDuplicateCatalogueProduct(
            item.productSnapshot.name,
            item.productSnapshot.brand,
            session
          );
          if (duplicate) {
            item.productId = duplicate._id;
            item.productSnapshot.sku = duplicate.sku || undefined;
            item.productSnapshot.brand = duplicate.brand;
            item.productSnapshot.primaryUnit = duplicate.primaryUnit;
          } else {
            const autoSku = await generateAutoSku(session);
            const catId = await resolveActiveCategoryId(undefined, session);
            const [newProd] = await Product.create(
              [
                {
                  name: item.productSnapshot.name,
                  sku: autoSku,
                  brand: item.productSnapshot.brand || "Generic",
                  categoryId: catId,
                  primaryUnit: item.unit as any,
                  purchasePrice: round2(item.unitPurchasePrice),
                  sellingPrice: round2(item.unitPurchasePrice),
                  minStockThreshold: 10,
                  status: "ACTIVE",
                  currentStock: 0,
                },
              ],
              { session }
            );
            item.productId = newProd._id;
            item.productSnapshot.sku = autoSku;
          }
        }

        // Prevent inwarding purchase-only items without a catalogue product into physical stock
        if (!item.productId && (multiLoc || item.destinationLocationId || (item.destinationSplits && item.destinationSplits.length > 0))) {
          throw new Error(
            `Purchase-only item '${item.productSnapshot?.name}' cannot be received into Warehouse or Retail stock. Enable 'Save to Catalogue' or select an existing catalogue product.`
          );
        }

        const allocations = await resolveDestinationAllocations({
          expectedQty: item.orderedQty,
          itemSplits: item.destinationSplits,
          itemLocationId: item.destinationLocationId,
          defaultLocationId: params.destinationLocationId,
          multiLoc,
          session,
        });

        // Process inventory stock & batches if item has a catalogue productId
        let itemBatches: any[] = [];
        if (item.productId) {
          itemBatches =
            item.batches && item.batches.length > 0
              ? item.batches
              : [
                  {
                    batchNumber: `BAT-${params.purchaseNumber.replace(/[^0-9]/g, "")}-${String(
                      item.productId
                    ).slice(-4)}`,
                    quantity: item.orderedQty,
                  },
                ];

          if (multiLoc && allocations.length > 0) {
            await applyBatchesAcrossAllocations({
              productId: item.productId,
              batches: itemBatches,
              allocations,
              unitPurchasePrice: item.unitPurchasePrice,
              unit: item.unit,
              session,
            });
          } else {
            // 1. Atomic Product stock increment (legacy pre-migration fallback)
            await Product.findByIdAndUpdate(
              item.productId,
              { $inc: { currentStock: item.orderedQty } },
              { session }
            );

            // 2. Atomic Batch processing
            for (const b of itemBatches) {
              await upsertPurchaseBatch(item.productId, b, item.unitPurchasePrice, session);
            }
          }
        } else {
          // Purchase-only manual line item: do not mutate Product/Batch collections
          itemBatches =
            item.batches && item.batches.length > 0
              ? item.batches
              : [
                  {
                    batchNumber: `BAT-${params.purchaseNumber.replace(/[^0-9]/g, "")}-MAN`,
                    quantity: item.orderedQty,
                  },
                ];
        }

        const primaryAlloc = allocations[0];
        const destSummaryName =
          allocations.length > 1
            ? allocations.map((a) => `${a.loc.name} (${a.quantity})`).join(", ")
            : primaryAlloc?.loc?.name;

        receiptItems.push({
          productId: item.productId ? item.productId.toString() : undefined,
          productName: item.productSnapshot?.name,
          receivedQty: item.orderedQty,
          destinationLocationId: primaryAlloc?.loc?._id,
          destinationLocationName: destSummaryName,
          destinationAllocations: allocations.map((a) => ({
            destinationLocationId: a.loc._id,
            destinationLocationName: a.loc.name,
            quantity: a.quantity,
          })),
          recognizedValue: item.lineTotal,
          batches: itemBatches,
        });
      }

      // Advance absorption during immediate inward with provenance tracking:
      const purchaseId = new mongoose.Types.ObjectId();

      // Net liability after applying purchase's own upfront payment
      const upfrontApplied = Math.min(params.amountPaid, params.grandTotal);
      const remainingLiability = Math.max(0, round2(params.grandTotal - upfrontApplied));

      // Absorb available unallocated supplier advance if remaining liability exists
      const { totalAbsorbed: absorbedAdvance, adjustments } =
        await absorbSupplierAdvanceWithProvenance({
          supplierId: params.supplier._id,
          purchaseId,
          purchaseNumber: params.purchaseNumber,
          supplierInvoiceNumber: params.supplierInvoiceNumber,
          liabilityAmount: remainingLiability,
          session,
        });

      // Effective paid on this bill includes the upfront payment plus absorbed advance
      const effectiveAmountPaid = round2(params.amountPaid + absorbedAdvance);
      const finalOutstandingAmount = Math.max(0, round2(params.grandTotal - effectiveAmountPaid));

      const paymentStatus =
        finalOutstandingAmount === 0 && params.grandTotal > 0
          ? "PAID"
          : effectiveAmountPaid > 0
          ? "PARTIALLY_PAID"
          : "UNPAID";

      // If upfront payment exceeded grandTotal, the excess increases supplier advance credit
      const excessUpfrontPayment = Math.max(0, round2(params.amountPaid - params.grandTotal));
      const netAdvanceChange = round2(excessUpfrontPayment - absorbedAdvance);

      const receiptRecord: IPurchaseReceipt = {
        receiptNumber: `REC-${params.purchaseNumber}-01`,
        receiptDate: new Date(),
        receivedById: actor.id,
        receivedByName: actor.name,
        items: receiptItems,
        totalRecognizedValue: params.grandTotal,
        notes: "Full receipt upon purchase bill creation",
      };

      // 3. Create purchase with full receipt and recognized liability
      const [newPurchase] = await Purchase.create(
        [
          {
            _id: purchaseId,
            purchaseNumber: params.purchaseNumber,
            supplierId: params.supplier._id,
            supplierSnapshot: params.supplierSnapshot,
            supplierInvoiceNumber: params.supplierInvoiceNumber,
            supplierInvoiceDate: params.supplierInvoiceDate,
            purchaseDate: params.purchaseDate,
            items: params.items,
            subtotal: params.subtotal,
            discountAmount: params.totalDiscount,
            taxAmount: params.totalTax,
            grandTotal: params.grandTotal,
            receivedQty: totalReceivedQty,
            recognizedInvoiceValue: params.grandTotal,
            amountPaid: effectiveAmountPaid,
            paymentMethod: params.paymentMethod,
            paymentReference: params.paymentReference,
            outstandingAmount: finalOutstandingAmount,
            paymentStatus,
            status: "RECEIVED",
            advanceAdjustments: adjustments,
            receipts: [receiptRecord],
            amendments: [],
            notes: params.notes,
            createdById: new mongoose.Types.ObjectId(actor.id),
          },
        ],
        { session }
      );

      createdPurchaseId = newPurchase._id.toString();

      // 4. Atomic Supplier Ledger update
      await Supplier.findByIdAndUpdate(
        params.supplier._id,
        {
          $inc: {
            totalPurchases: params.grandTotal,
            totalPaid: params.amountPaid,
            outstandingBalance: finalOutstandingAmount,
            advanceBalance: netAdvanceChange,
          },
        },
        { session }
      );

      // 5. If upfront payment exceeded grand total, register unallocated advance with provenance
      if (excessUpfrontPayment > 0) {
        const paymentNumber = await generatePaymentNumber(session);
        await SupplierPayment.create(
          [
            {
              paymentNumber,
              supplierId: params.supplier._id,
              supplierSnapshot: {
                name: params.supplier.name,
                phone: params.supplier.phone,
                gstin: params.supplier.gstin,
              },
              paymentDate: params.purchaseDate || new Date(),
              amount: excessUpfrontPayment,
              paymentMethod: (params.paymentMethod as any) || "CASH",
              paymentReference: params.paymentReference,
              allocations: [],
              unallocatedAmount: excessUpfrontPayment,
              advanceRemaining: excessUpfrontPayment,
              advanceConsumed: 0,
              advanceAdjustments: [],
              notes: `Excess advance credit from purchase bill ${params.purchaseNumber}`,
              status: "RECORDED",
              createdById: new mongoose.Types.ObjectId(actor.id),
              createdByName: actor.name,
            },
          ],
          { session }
        );
      }
    });
  } finally {
    await session.endSession();
  }

  await logAuditEvent({
    action: "PURCHASE_INWARD_CONFIRMED" as any,
    userId: actor.id,
    userName: actor.name,
    ipAddress: actor.ip,
    details: {
      purchaseId: createdPurchaseId,
      purchaseNumber: params.purchaseNumber,
      recognizedValue: params.grandTotal,
      amountPaid: params.amountPaid,
    },
  });

  return getPurchaseById(createdPurchaseId);
}

/**
 * Confirms physical goods inward against an existing purchase bill
 * Supports partial or full receipt with deterministic financial recognition
 * Enforces native MongoDB transactions and strict database idempotency
 */
export async function confirmPurchaseInward(
  id: string,
  input: ConfirmInwardInput,
  actor: ActorContext
): Promise<IPurchase> {
  await connectDB();

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new Error("Invalid purchase order ID format");
  }

  const trimmedIdempotencyKey = input.idempotencyKey?.trim() || undefined;
  const payloadHash = trimmedIdempotencyKey ? computeInwardPayloadHash(input) : undefined;
  let isIdempotentReplay = false;

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const purchase = await Purchase.findById(id).session(session);
      if (!purchase) {
        throw new Error("Purchase order not found");
      }

      if (trimmedIdempotencyKey) {
        const existingReceipt = (purchase.receipts || []).find(
          (r) => r.idempotencyKey === trimmedIdempotencyKey
        );
        if (existingReceipt) {
          if (existingReceipt.payloadHash && existingReceipt.payloadHash !== payloadHash) {
            throw new Error("Idempotency key reused with a different inward payload");
          }
          isIdempotentReplay = true;
          return;
        }
      }

      if (purchase.status === "CANCELLED") {
        throw new Error("Cannot inward stock on a cancelled purchase bill");
      }

      if (purchase.status === "RECEIVED") {
        throw new Error(`Purchase '${purchase.purchaseNumber}' is already fully received. Duplicate inward rejected.`);
      }

      let totalNewlyRecognizedValue = 0;
      let totalNewlyReceivedQty = 0;
      const receiptItems: any[] = [];

      for (const inwardItem of input.items) {
        const lineItem = purchase.items.find((it) => {
          if (inwardItem.itemId && (it as any)._id?.toString() === inwardItem.itemId) {
            return true;
          }
          if (
            inwardItem.productId &&
            it.productId &&
            it.productId.toString() === inwardItem.productId
          ) {
            return true;
          }
          return false;
        });
        if (!lineItem) {
          throw new Error(
            `Line item '${inwardItem.itemId || inwardItem.productId}' does not exist on this purchase bill`
          );
        }

        const remainingOrdered = round2(lineItem.orderedQty - lineItem.receivedQty);
        if (inwardItem.receivedQty > remainingOrdered) {
          throw new Error(
            `Received quantity (${inwardItem.receivedQty}) exceeds remaining ordered quantity (${remainingOrdered}) for product '${lineItem.productSnapshot?.name}'`
          );
        }

        // Validate sum of batch quantities equals received quantity
        const batchSum = inwardItem.batches.reduce((sum, b) => sum + b.quantity, 0);
        if (round2(batchSum) !== round2(inwardItem.receivedQty)) {
          throw new Error(
            `Sum of batch quantities (${batchSum}) must equal received quantity (${inwardItem.receivedQty}) for product '${lineItem.productSnapshot?.name}'`
          );
        }

        // Deterministic Financial Allocation:
        // Final receipt absorbs any rounding remainder so total recognized matches line total exactly
        let itemRecognizedIncrement = 0;
        const newCumulativeReceived = round2(lineItem.receivedQty + inwardItem.receivedQty);

        if (newCumulativeReceived === lineItem.orderedQty) {
          // Final receipt: absorbs exact remainder
          itemRecognizedIncrement = round2(lineItem.lineTotal - lineItem.recognizedValue);
        } else {
          // Partial receipt: proportional allocation
          itemRecognizedIncrement = round2(
            (inwardItem.receivedQty / lineItem.orderedQty) * lineItem.lineTotal
          );
        }

        const multiLoc = await isMultiLocationConfigured(session);
        if (
          !lineItem.productId &&
          (multiLoc ||
            inwardItem.destinationLocationId ||
            (inwardItem.destinationSplits && inwardItem.destinationSplits.length > 0))
        ) {
          throw new Error(
            `Purchase-only item '${lineItem.productSnapshot?.name}' has no catalogue product and cannot be inwarded into Warehouse or Retail stock.`
          );
        }

        if (multiLoc && input.destinationLocationId) {
          await validateActiveDestinationLocation(input.destinationLocationId, session);
        }

        const allocations = await resolveDestinationAllocations({
          expectedQty: inwardItem.receivedQty,
          itemSplits: inwardItem.destinationSplits,
          itemLocationId: inwardItem.destinationLocationId,
          defaultLocationId: input.destinationLocationId,
          multiLoc,
          session,
        });

        // 1. Update Stock & Batches atomically (if catalogue product)
        if (lineItem.productId) {
          if (multiLoc && allocations.length > 0) {
            await applyBatchesAcrossAllocations({
              productId: lineItem.productId,
              batches: inwardItem.batches,
              allocations,
              unitPurchasePrice: lineItem.unitPurchasePrice,
              unit: lineItem.unit,
              session,
            });
          } else {
            await Product.findByIdAndUpdate(
              lineItem.productId,
              { $inc: { currentStock: inwardItem.receivedQty } },
              { session }
            );

            for (const b of inwardItem.batches) {
              await upsertPurchaseBatch(lineItem.productId, b, lineItem.unitPurchasePrice, session);
            }
          }
        }

        // Update line item counters
        lineItem.receivedQty = newCumulativeReceived;
        lineItem.recognizedValue = round2(lineItem.recognizedValue + itemRecognizedIncrement);

        totalNewlyReceivedQty = round2(totalNewlyReceivedQty + inwardItem.receivedQty);
        totalNewlyRecognizedValue = round2(totalNewlyRecognizedValue + itemRecognizedIncrement);

        const primaryAlloc = allocations[0];
        const destSummaryName =
          allocations.length > 1
            ? allocations.map((a) => `${a.loc.name} (${a.quantity})`).join(", ")
            : primaryAlloc?.loc?.name;

        receiptItems.push({
          productId: lineItem.productId ? lineItem.productId.toString() : undefined,
          itemId: (lineItem as any)._id ? (lineItem as any)._id.toString() : undefined,
          productName: lineItem.productSnapshot?.name,
          receivedQty: inwardItem.receivedQty,
          recognizedValue: itemRecognizedIncrement,
          destinationLocationId: primaryAlloc?.loc?._id,
          destinationLocationName: destSummaryName,
          destinationAllocations: allocations.map((a) => ({
            destinationLocationId: a.loc._id,
            destinationLocationName: a.loc.name,
            quantity: a.quantity,
          })),
          batches: inwardItem.batches,
        });
      }

      // Update purchase counters
      purchase.receivedQty = round2(purchase.receivedQty + totalNewlyReceivedQty);
      purchase.recognizedInvoiceValue = round2(
        purchase.recognizedInvoiceValue + totalNewlyRecognizedValue
      );
      purchase.outstandingAmount = Math.max(
        0,
        round2(purchase.recognizedInvoiceValue - purchase.amountPaid)
      );

      // Status resolution
      const allFullyReceived = purchase.items.every(
        (it) => it.receivedQty >= it.orderedQty
      );
      purchase.status = allFullyReceived ? "RECEIVED" : "PARTIALLY_RECEIVED";

      // Payment status resolution
      if (purchase.amountPaid >= purchase.recognizedInvoiceValue && purchase.recognizedInvoiceValue > 0) {
        purchase.paymentStatus = "PAID";
      } else if (purchase.amountPaid > 0) {
        purchase.paymentStatus = "PARTIALLY_PAID";
      } else {
        purchase.paymentStatus = "UNPAID";
      }

      const receiptCount = (purchase.receipts?.length || 0) + 1;
      const receiptNumber = `REC-${purchase.purchaseNumber}-${String(receiptCount).padStart(2, "0")}`;

      purchase.receipts.push({
        receiptNumber,
        receiptDate: new Date(),
        receivedById: actor.id as any,
        receivedByName: actor.name,
        items: receiptItems,
        totalRecognizedValue: totalNewlyRecognizedValue,
        notes: input.notes?.trim(),
        idempotencyKey: trimmedIdempotencyKey,
        payloadHash,
      });

      purchase.updatedById = new mongoose.Types.ObjectId(actor.id);
      await purchase.save({ session });

      // 3. Increment Supplier Financial Ledger atomically with advance absorption and provenance
      const priorRecognized = round2(purchase.recognizedInvoiceValue - totalNewlyRecognizedValue);
      const priorAppliedUpfront = Math.min(purchase.amountPaid, priorRecognized);
      const newAppliedUpfront = Math.min(purchase.amountPaid, purchase.recognizedInvoiceValue);
      const newlyAppliedUpfront = round2(newAppliedUpfront - priorAppliedUpfront);
      const netInwardLiability = round2(totalNewlyRecognizedValue - newlyAppliedUpfront);

      let absorbedSupplierAdvance = 0;
      if (netInwardLiability > 0) {
        const { totalAbsorbed, adjustments } = await absorbSupplierAdvanceWithProvenance({
          supplierId: purchase.supplierId,
          purchaseId: purchase._id,
          purchaseNumber: purchase.purchaseNumber,
          supplierInvoiceNumber: purchase.supplierInvoiceNumber,
          liabilityAmount: netInwardLiability,
          session,
        });

        absorbedSupplierAdvance = totalAbsorbed;
        if (adjustments.length > 0) {
          purchase.advanceAdjustments = purchase.advanceAdjustments || [];
          for (const adj of adjustments) {
            purchase.advanceAdjustments.push(adj as any);
          }
        }
      }

      // Check if bill had excess upfront payment upon full receipt completion
      const excessUpfrontToCredit =
        allFullyReceived && purchase.amountPaid > purchase.recognizedInvoiceValue
          ? round2(purchase.amountPaid - purchase.recognizedInvoiceValue)
          : 0;

      if (absorbedSupplierAdvance > 0) {
        purchase.amountPaid = round2(purchase.amountPaid + absorbedSupplierAdvance);
        purchase.outstandingAmount = Math.max(
          0,
          round2(purchase.recognizedInvoiceValue - purchase.amountPaid)
        );
        purchase.paymentStatus =
          purchase.outstandingAmount === 0 && purchase.recognizedInvoiceValue > 0
            ? "PAID"
            : purchase.amountPaid > 0
            ? "PARTIALLY_PAID"
            : "UNPAID";
        await purchase.save({ session });
      } else if (excessUpfrontToCredit > 0) {
        purchase.amountPaid = purchase.recognizedInvoiceValue;
        purchase.outstandingAmount = 0;
        purchase.paymentStatus = "PAID";
        await purchase.save({ session });
      }

      const supplierOutstandingIncrement = round2(netInwardLiability - absorbedSupplierAdvance);
      const netAdvanceChange = round2(excessUpfrontToCredit - absorbedSupplierAdvance);

      await Supplier.findByIdAndUpdate(
        purchase.supplierId,
        {
          $inc: {
            totalPurchases: totalNewlyRecognizedValue,
            totalPaid: round2(newlyAppliedUpfront + excessUpfrontToCredit),
            outstandingBalance: supplierOutstandingIncrement,
            advanceBalance: netAdvanceChange,
          },
        },
        { session }
      );

      // Register excess upfront payment as unallocated advance credit with provenance
      if (excessUpfrontToCredit > 0) {
        const paymentNumber = await generatePaymentNumber(session);
        await SupplierPayment.create(
          [
            {
              paymentNumber,
              supplierId: purchase.supplierId,
              supplierSnapshot: {
                name: purchase.supplierSnapshot.name,
                phone: purchase.supplierSnapshot.phone,
                gstin: purchase.supplierSnapshot.gstin,
              },
              paymentDate: new Date(),
              amount: excessUpfrontToCredit,
              paymentMethod: (purchase.paymentMethod as any) || "CASH",
              paymentReference: purchase.paymentReference,
              allocations: [],
              unallocatedAmount: excessUpfrontToCredit,
              advanceRemaining: excessUpfrontToCredit,
              advanceConsumed: 0,
              advanceAdjustments: [],
              notes: `Excess advance credit from purchase bill ${purchase.purchaseNumber}`,
              status: "RECORDED",
              createdById: new mongoose.Types.ObjectId(actor.id),
              createdByName: actor.name,
            },
          ],
          { session }
        );
      }
    });
  } finally {
    await session.endSession();
  }

  if (!isIdempotentReplay) {
    await logAuditEvent({
      action: "PURCHASE_INWARD_CONFIRMED" as any,
      userId: actor.id,
      userName: actor.name,
      ipAddress: actor.ip,
      details: {
        purchaseId: id,
        itemsCount: input.items.length,
      },
    });
  }

  return getPurchaseById(id);
}

/**
 * Updates a purchase draft (only allowed while in DRAFT status)
 */
export async function updatePurchaseDraft(
  id: string,
  input: UpdatePurchaseDraftInput,
  actor: ActorContext
): Promise<IPurchase> {
  await connectDB();

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const purchase = await Purchase.findById(id).session(session);
      if (!purchase) {
        throw new Error("Purchase order not found");
      }

      const isDraft = purchase.status === "DRAFT";
      const isUnreceivedPending =
        purchase.status === "PENDING_RECEIPT" &&
        (purchase.receivedQty || 0) === 0 &&
        (purchase.receipts?.length || 0) === 0;

      if (!isDraft && !isUnreceivedPending) {
        throw new Error(
          `Cannot directly edit purchase in '${purchase.status}' status. Use controlled amendments.`
        );
      }

      if (input.supplierId && input.supplierId !== purchase.supplierId.toString()) {
        if (!isDraft && (purchase.amountPaid || 0) > 0) {
          throw new Error(
            "Cannot change supplier on a pending purchase with an upfront payment recorded."
          );
        }
        const supplier = await Supplier.findById(input.supplierId).session(session);
        if (!supplier) {
          throw new Error("Selected supplier not found");
        }
        if (supplier.status !== "ACTIVE") {
          throw new Error(`Supplier '${supplier.name}' is not ACTIVE`);
        }
        purchase.supplierId = supplier._id as mongoose.Types.ObjectId;
        purchase.supplierSnapshot = {
          name: supplier.name,
          contactPerson: supplier.contactPerson,
          phone: supplier.phone,
          email: supplier.email,
          gstin: supplier.gstin,
          address: supplier.address,
        };
      }

      if (input.supplierInvoiceNumber) {
        purchase.supplierInvoiceNumber = input.supplierInvoiceNumber.trim();
      }
      if (input.supplierInvoiceDate) {
        purchase.supplierInvoiceDate = new Date(input.supplierInvoiceDate);
      }
      if (input.purchaseDate) {
        purchase.purchaseDate = new Date(input.purchaseDate);
      }
      if (input.notes !== undefined) {
        purchase.notes = input.notes.trim() || undefined;
      }
      if (input.status) {
        if (!isDraft && input.status === "DRAFT") {
          throw new Error("Cannot revert a pending purchase back to DRAFT.");
        }
        purchase.status = input.status;
      }
      if (input.amountPaid !== undefined && isDraft) {
        purchase.amountPaid = round2(input.amountPaid);
        purchase.paymentStatus = purchase.amountPaid > 0 ? "PARTIALLY_PAID" : "UNPAID";
      }
      if (input.destinationLocationId !== undefined) {
        if (input.destinationLocationId) {
          const prefLoc = await validateActiveDestinationLocation(
            input.destinationLocationId,
            session
          );
          purchase.preferredDestinationLocationId = prefLoc._id as mongoose.Types.ObjectId;
          purchase.preferredDestinationLocationName = prefLoc.name;
        } else {
          purchase.preferredDestinationLocationId = undefined;
          purchase.preferredDestinationLocationName = undefined;
        }
      }

      if (input.items && input.items.length > 0) {
        let subtotal = 0;
        let totalDiscount = 0;
        let totalTax = 0;
        let grandTotal = 0;

        const items: any[] = [];

        for (const itemInput of input.items) {
          const existing = purchase.items.find(
            (it) =>
              (it.productId && itemInput.productId && it.productId.toString() === itemInput.productId) ||
              ((it as any)._id && itemInput.itemId && (it as any)._id.toString() === itemInput.itemId)
          );

          let productId: mongoose.Types.ObjectId | undefined = undefined;
          let productSnapshot: PurchaseProductSnapshot;
          let unit: string = "BAGS";

          if (itemInput.isManualProduct) {
            const manualName = (itemInput.manualProductName || "").trim();
            const manualBrand = (itemInput.manualBrand || "").trim() || "Generic";
            const manualUnit = (itemInput.manualUnit || "").trim() || "BAGS";
            unit = manualUnit;

            productSnapshot = {
              name: manualName,
              sku: undefined,
              brand: manualBrand,
              primaryUnit: manualUnit,
              barcode: undefined,
            };

            if (itemInput.saveToCatalogue) {
              const duplicate = await findDuplicateCatalogueProduct(
                manualName,
                manualBrand,
                session
              );
              if (duplicate) {
                productId = duplicate._id as mongoose.Types.ObjectId;
                productSnapshot.sku = duplicate.sku || undefined;
                productSnapshot.brand = duplicate.brand;
                productSnapshot.primaryUnit = duplicate.primaryUnit;
              } else {
                const autoSku = await generateAutoSku(session);
                const catId = await resolveActiveCategoryId(itemInput.manualCategoryId, session);
                const [newProd] = await Product.create(
                  [
                    {
                      name: manualName,
                      sku: autoSku,
                      brand: manualBrand,
                      categoryId: catId,
                      primaryUnit: manualUnit as any,
                      purchasePrice: round2(itemInput.unitPurchasePrice),
                      sellingPrice: round2(
                        itemInput.manualSellingPrice || itemInput.unitPurchasePrice
                      ),
                      minStockThreshold: 10,
                      status: "ACTIVE",
                      currentStock: 0,
                    },
                  ],
                  { session }
                );
                productId = newProd._id as mongoose.Types.ObjectId;
                productSnapshot.sku = autoSku;
              }
            }
          } else {
            const product = await Product.findById(itemInput.productId).session(session);
            if (!product) {
              throw new Error(`Product '${itemInput.productId}' not found`);
            }
            productId = product._id as mongoose.Types.ObjectId;
            unit = product.primaryUnit;
            productSnapshot = existing?.productSnapshot || {
              name: product.name,
              sku: product.sku || undefined,
              brand: product.brand,
              primaryUnit: product.primaryUnit,
              barcode: product.barcode || undefined,
            };
          }

          let itemPrefLoc: any = null;
          if (itemInput.destinationLocationId) {
            itemPrefLoc = await validateActiveDestinationLocation(
              itemInput.destinationLocationId,
              session
            );
          }

          const calc = calculateItemLineValues(
            itemInput.orderedQty,
            itemInput.unitPurchasePrice,
            itemInput.discountAmount || 0,
            itemInput.taxRate || 0
          );

          items.push({
            productId,
            isManualProduct: Boolean(itemInput.isManualProduct),
            saveToCatalogue: Boolean(itemInput.saveToCatalogue),
            productSnapshot,
            orderedQty: itemInput.orderedQty,
            receivedQty: 0,
            unit,
            unitPurchasePrice: round2(itemInput.unitPurchasePrice),
            discountAmount: calc.discount,
            taxRate: round2(itemInput.taxRate || 0),
            taxAmount: calc.tax,
            lineTotal: calc.lineTotal,
            recognizedValue: 0,
            preferredDestinationLocationId: itemPrefLoc?._id,
            preferredDestinationLocationName: itemPrefLoc?.name,
            batches: itemInput.batches || [],
          });

          subtotal = round2(subtotal + calc.taxable);
          totalDiscount = round2(totalDiscount + calc.discount);
          totalTax = round2(totalTax + calc.tax);
          grandTotal = round2(grandTotal + calc.lineTotal);
        }

        purchase.items = items as any;
        purchase.subtotal = subtotal;
        purchase.discountAmount = totalDiscount;
        purchase.taxAmount = totalTax;
        purchase.grandTotal = grandTotal;
      }

      purchase.updatedById = new mongoose.Types.ObjectId(actor.id);
      await purchase.save({ session });

      await logAuditEvent({
        action: "PURCHASE_UPDATED" as any,
        userId: actor.id,
        userName: actor.name,
        ipAddress: actor.ip,
        details: {
          purchaseId: purchase._id.toString(),
          purchaseNumber: purchase.purchaseNumber,
          status: purchase.status,
        },
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  return getPurchaseById(id);
}

/**
 * Cancels an unreceived purchase bill
 */
export async function cancelPurchase(
  id: string,
  reason: string,
  actor: ActorContext
): Promise<IPurchase> {
  await connectDB();

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const purchase = await Purchase.findById(id).session(session);
      if (!purchase) {
        throw new Error("Purchase order not found");
      }

      if (purchase.status === "CANCELLED") {
        throw new Error("Purchase order is already cancelled");
      }

      // Strictly block cancellation if goods have been inwarded into physical stock
      if (
        purchase.receivedQty > 0 ||
        purchase.status === "PARTIALLY_RECEIVED" ||
        purchase.status === "RECEIVED"
      ) {
        throw new Error(
          `Cannot cancel purchase '${purchase.purchaseNumber}' because ${purchase.receivedQty} units have already been received into stock. Use Purchase Returns to reverse received stock.`
        );
      }

      // Block cancellation if linked payments or advance adjustments exist
      if ((purchase.amountPaid || 0) > 0 || (purchase.advanceAdjustments?.length || 0) > 0) {
        throw new Error(
          `Cannot cancel purchase '${purchase.purchaseNumber}' because ₹${(purchase.amountPaid || 0).toFixed(
            2
          )} in payments or advance adjustments is linked. Reverse linked payments first.`
        );
      }

      purchase.status = "CANCELLED";
      purchase.updatedById = new mongoose.Types.ObjectId(actor.id);
      await purchase.save({ session });

      await logAuditEvent({
        action: "PURCHASE_CANCELLED" as any,
        userId: actor.id,
        userName: actor.name,
        ipAddress: actor.ip,
        details: {
          purchaseId: purchase._id.toString(),
          purchaseNumber: purchase.purchaseNumber,
          reason,
        },
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  return getPurchaseById(id);
}

/**
 * Controlled purchase amendment with Floor Guard constraint
 */
export async function amendPurchase(
  id: string,
  input: AmendPurchaseInput,
  actor: ActorContext
): Promise<IPurchase> {
  await connectDB();

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const purchase = await Purchase.findById(id).session(session);
      if (!purchase) {
        throw new Error("Purchase order not found");
      }

      if (purchase.status === "CANCELLED") {
        throw new Error("Cannot amend a cancelled purchase order");
      }

      const previousItems = JSON.parse(JSON.stringify(purchase.items));
      const previousGrandTotal = purchase.grandTotal;

      // Ensure no already-received line item was removed
      for (const existingItem of purchase.items) {
        if ((existingItem.receivedQty || 0) > 0) {
          const stillPresent = input.items.some(
            (itemInput) =>
              (existingItem.productId &&
                itemInput.productId &&
                existingItem.productId.toString() === itemInput.productId) ||
              ((existingItem as any)._id &&
                itemInput.itemId &&
                (existingItem as any)._id.toString() === itemInput.itemId)
          );
          if (!stillPresent) {
            throw new Error(
              `Floor Guard: Cannot remove '${existingItem.productSnapshot?.name}' because ${existingItem.receivedQty} ${existingItem.unit} have already been received.`
            );
          }
        }
      }

      // Floor Guard + Received-Line Pricing Protection
      for (const itemInput of input.items) {
        const existing = purchase.items.find(
          (it) =>
            (it.productId && itemInput.productId && it.productId.toString() === itemInput.productId) ||
            ((it as any)._id && itemInput.itemId && (it as any)._id.toString() === itemInput.itemId)
        );
        if (existing && existing.receivedQty > 0) {
          if (itemInput.orderedQty < existing.receivedQty) {
            throw new Error(
              `Floor Guard: Cannot reduce ordered quantity for '${existing.productSnapshot?.name}' below already received quantity (${existing.receivedQty} ${existing.unit}).`
            );
          }
          if (
            Math.abs(round2(itemInput.unitPurchasePrice) - round2(existing.unitPurchasePrice)) > 0.01 ||
            Math.abs(round2(itemInput.discountAmount || 0) - round2(existing.discountAmount || 0)) > 0.01 ||
            Math.abs(round2(itemInput.taxRate || 0) - round2(existing.taxRate || 0)) > 0.01
          ) {
            throw new Error(
              `Cannot modify price, discount, or GST on '${existing.productSnapshot?.name}' because ${existing.receivedQty} ${existing.unit} have already been received into stock.`
            );
          }
        }
      }

      if (input.supplierInvoiceNumber) {
        purchase.supplierInvoiceNumber = input.supplierInvoiceNumber.trim();
      }
      if (input.supplierInvoiceDate) {
        purchase.supplierInvoiceDate = new Date(input.supplierInvoiceDate);
      }
      if (input.purchaseDate) {
        purchase.purchaseDate = new Date(input.purchaseDate);
      }
      if (input.notes !== undefined) {
        purchase.notes = input.notes.trim() || undefined;
      }
      if (input.destinationLocationId !== undefined) {
        if (input.destinationLocationId) {
          const prefLoc = await validateActiveDestinationLocation(
            input.destinationLocationId,
            session
          );
          purchase.preferredDestinationLocationId = prefLoc._id as mongoose.Types.ObjectId;
          purchase.preferredDestinationLocationName = prefLoc.name;
        } else {
          purchase.preferredDestinationLocationId = undefined;
          purchase.preferredDestinationLocationName = undefined;
        }
      }

      let subtotal = 0;
      let totalDiscount = 0;
      let totalTax = 0;
      let grandTotal = 0;

      const revisedItems: any[] = [];

      for (const itemInput of input.items) {
        const existing = purchase.items.find(
          (it) =>
            (it.productId && itemInput.productId && it.productId.toString() === itemInput.productId) ||
            ((it as any)._id && itemInput.itemId && (it as any)._id.toString() === itemInput.itemId)
        );

        let productId: mongoose.Types.ObjectId | undefined = undefined;
        let productSnapshot: PurchaseProductSnapshot;
        let unit: string = "BAGS";

        if (itemInput.isManualProduct || (!itemInput.productId && existing?.isManualProduct)) {
          unit = existing?.unit || itemInput.manualUnit || "BAGS";
          productSnapshot = existing?.productSnapshot || {
            name: itemInput.manualProductName || "Manual Item",
            brand: itemInput.manualBrand || "Generic",
            primaryUnit: unit,
          };
          productId = existing?.productId
            ? new mongoose.Types.ObjectId(existing.productId)
            : undefined;
        } else {
          const product = await Product.findById(itemInput.productId).session(session);
          if (!product) {
            throw new Error(`Product '${itemInput.productId}' not found`);
          }
          productId = product._id as mongoose.Types.ObjectId;
          unit = product.primaryUnit;
          productSnapshot = existing?.productSnapshot || {
            name: product.name,
            sku: product.sku || undefined,
            brand: product.brand,
            primaryUnit: product.primaryUnit,
            barcode: product.barcode || undefined,
          };
        }

        let itemPrefLocId = existing?.preferredDestinationLocationId;
        let itemPrefLocName = existing?.preferredDestinationLocationName;
        if (itemInput.destinationLocationId !== undefined) {
          if (itemInput.destinationLocationId) {
            const loc = await validateActiveDestinationLocation(
              itemInput.destinationLocationId,
              session
            );
            itemPrefLocId = loc._id as any;
            itemPrefLocName = loc.name;
          } else {
            itemPrefLocId = undefined;
            itemPrefLocName = undefined;
          }
        }

        const calc = calculateItemLineValues(
          itemInput.orderedQty,
          itemInput.unitPurchasePrice,
          itemInput.discountAmount || 0,
          itemInput.taxRate || 0
        );

        revisedItems.push({
          productId,
          isManualProduct: Boolean(itemInput.isManualProduct || existing?.isManualProduct),
          saveToCatalogue: Boolean(itemInput.saveToCatalogue || existing?.saveToCatalogue),
          productSnapshot,
          orderedQty: itemInput.orderedQty,
          receivedQty: existing ? existing.receivedQty : 0,
          unit,
          unitPurchasePrice: round2(itemInput.unitPurchasePrice),
          discountAmount: calc.discount,
          taxRate: round2(itemInput.taxRate || 0),
          taxAmount: calc.tax,
          lineTotal: calc.lineTotal,
          recognizedValue: existing ? existing.recognizedValue : 0,
          preferredDestinationLocationId: itemPrefLocId,
          preferredDestinationLocationName: itemPrefLocName,
          batches: existing?.batches || [],
        });

        subtotal = round2(subtotal + calc.taxable);
        totalDiscount = round2(totalDiscount + calc.discount);
        totalTax = round2(totalTax + calc.tax);
        grandTotal = round2(grandTotal + calc.lineTotal);
      }

      const amendmentNumber = (purchase.amendments?.length || 0) + 1;

      purchase.items = revisedItems as any;
      purchase.subtotal = subtotal;
      purchase.discountAmount = totalDiscount;
      purchase.taxAmount = totalTax;
      purchase.grandTotal = grandTotal;

      // Re-evaluate receipt status if ordered quantity increased above receivedQty
      if (purchase.receivedQty > 0) {
        const allFullyReceived = revisedItems.every(
          (it) => (it.receivedQty || 0) >= it.orderedQty
        );
        purchase.status = allFullyReceived ? "RECEIVED" : "PARTIALLY_RECEIVED";
      }

      purchase.amendments.push({
        amendmentNumber,
        amendedAt: new Date().toISOString(),
        amendedById: actor.id,
        amendedByName: actor.name,
        reason: input.reason.trim(),
        previousItems,
        revisedItems: JSON.parse(JSON.stringify(revisedItems)),
        previousGrandTotal,
        revisedGrandTotal: grandTotal,
      });

      purchase.updatedById = new mongoose.Types.ObjectId(actor.id);
      await purchase.save({ session });

      await logAuditEvent({
        action: "PURCHASE_AMENDED" as any,
        userId: actor.id,
        userName: actor.name,
        ipAddress: actor.ip,
        details: {
          purchaseId: purchase._id.toString(),
          purchaseNumber: purchase.purchaseNumber,
          amendmentNumber,
          reason: input.reason.trim(),
          previousGrandTotal,
          newGrandTotal: grandTotal,
        },
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  return getPurchaseById(id);
}
