import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { getNextFormattedNumber, getYearMonthPrefix } from "@/lib/counter";
import { StockLocation } from "@/models/stock-location";
import { WarehouseStock } from "@/models/warehouse-stock";
import { StockTransfer } from "@/models/stock-transfer";
import { StockCountSession } from "@/models/stock-count-session";
import { StockAdjustment } from "@/models/stock-adjustment";
import { Product } from "@/models/product";
import { Batch } from "@/models/batch";
import { Category } from "@/models/category";
import { Purchase } from "@/models/purchase";
import { Sale } from "@/models/sale";
import { SalesReturn } from "@/models/sales-return";
import { PurchaseReturn } from "@/models/purchase-return";
import { logAuditEvent } from "@/lib/auth";
import { adjustLocationStock, getRetailLocation } from "@/services/warehouse-stock.service";
import { generateAdjustmentNumber, type ActorContext } from "@/services/inventory.service";
import type { IStockLocation, IStockTransfer } from "@/types/warehouse";

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

async function generateTransferNumber(_session?: mongoose.ClientSession): Promise<string> {
  const prefix = getYearMonthPrefix("TRF");
  return getNextFormattedNumber({
    prefix,
    findMaxExistingSeq: async () => {
      const last = await StockTransfer.findOne({ transferNumber: { $regex: `^${prefix}` } })
        .sort({ transferNumber: -1 })
        .select("transferNumber")
        .lean();
      if (!last?.transferNumber) return 0;
      const tail = parseInt(last.transferNumber.replace(prefix, ""), 10);
      return isNaN(tail) ? 0 : tail;
    },
  });
}

async function generateAuditSessionNumber(_session?: mongoose.ClientSession): Promise<string> {
  const prefix = getYearMonthPrefix("WHA");
  return getNextFormattedNumber({
    prefix,
    findMaxExistingSeq: async () => {
      const last = await StockCountSession.findOne({ sessionNumber: { $regex: `^${prefix}` } })
        .sort({ sessionNumber: -1 })
        .select("sessionNumber")
        .lean();
      if (!last?.sessionNumber) return 0;
      const tail = parseInt(last.sessionNumber.replace(prefix, ""), 10);
      return isNaN(tail) ? 0 : tail;
    },
  });
}

// ============================================================================
// 1. STOCK LOCATIONS (WAREHOUSES & RETAIL SHOP)
// ============================================================================

export async function listLocations(filters?: {
  type?: "RETAIL" | "WAREHOUSE" | "ALL";
  status?: "ACTIVE" | "INACTIVE" | "ALL";
  search?: string;
}) {
  await connectDB();
  const query: Record<string, unknown> = {};
  if (filters?.type && filters.type !== "ALL") query.type = filters.type;
  if (filters?.status && filters.status !== "ALL") query.status = filters.status;
  if (filters?.search?.trim()) {
    const q = filters.search.trim();
    query.$or = [
      { name: { $regex: q, $options: "i" } },
      { code: { $regex: q, $options: "i" } },
      { address: { $regex: q, $options: "i" } },
      { contactPerson: { $regex: q, $options: "i" } },
    ];
  }

  const locations = await StockLocation.find(query).sort({ type: 1, name: 1 }).lean();

  // Attach live stock summary per location
  const stockAgg = await WarehouseStock.aggregate([
    {
      $group: {
        _id: "$locationId",
        distinctProducts: { $addToSet: "$productId" },
        totalAvailable: { $sum: "$quantity" },
        totalInTransit: { $sum: "$inTransitQuantity" },
      },
    },
  ]);

  const summaryMap = new Map(
    stockAgg.map((s) => [
      s._id.toString(),
      {
        distinctProducts: (s.distinctProducts || []).length,
        totalAvailable: round2(s.totalAvailable || 0),
        totalInTransit: round2(s.totalInTransit || 0),
      },
    ])
  );

  return locations.map((loc) => ({
    ...loc,
    _id: loc._id.toString(),
    id: loc._id.toString(),
    stockSummary: summaryMap.get(loc._id.toString()) || {
      distinctProducts: 0,
      totalAvailable: 0,
      totalInTransit: 0,
    },
  }));
}

export async function getLocationById(id: string) {
  await connectDB();
  if (!mongoose.Types.ObjectId.isValid(id)) throw new Error("Invalid location ID.");
  const loc = await StockLocation.findById(id).lean();
  if (!loc) throw new Error("Warehouse location not found.");
  return { ...loc, _id: loc._id.toString(), id: loc._id.toString() };
}

export async function createLocation(
  input: {
    name: string;
    code: string;
    type: "RETAIL" | "WAREHOUSE";
    address?: string;
    contactPerson?: string;
    contactNumber?: string;
    capacity?: number;
    capacityUnit?: string;
    notes?: string;
  },
  actor: ActorContext
): Promise<IStockLocation> {
  await connectDB();

  const normalizedCode = input.code.trim().toUpperCase();
  const existingCode = await StockLocation.findOne({ code: normalizedCode });
  if (existingCode) {
    throw new Error(`Location code '${normalizedCode}' already exists.`);
  }

  if (input.type === "RETAIL") {
    const existingRetail = await StockLocation.findOne({ type: "RETAIL", status: "ACTIVE" });
    if (existingRetail) {
      throw new Error(
        `An active Retail location ('${existingRetail.name}') already exists. Only one active retail shop location is permitted.`
      );
    }
  }

  const created = await StockLocation.create({
    ...input,
    name: input.name.trim(),
    code: normalizedCode,
    status: "ACTIVE",
  });

  await logAuditEvent({
    userId: actor.id,
    userName: actor.name,
    action: "STOCK_LOCATION_CREATED" as any,
    targetUserId: created._id.toString(),
    targetUserName: created.name,
    details: { code: created.code, type: created.type },
    ipAddress: actor.ip,
  });

  return created.toJSON() as unknown as IStockLocation;
}

export async function updateLocation(
  id: string,
  input: {
    name?: string;
    address?: string;
    contactPerson?: string;
    contactNumber?: string;
    capacity?: number;
    capacityUnit?: string;
    notes?: string;
    status?: "ACTIVE" | "INACTIVE";
  },
  actor: ActorContext
): Promise<IStockLocation> {
  await connectDB();
  if (!mongoose.Types.ObjectId.isValid(id)) throw new Error("Invalid location ID.");

  const loc = await StockLocation.findById(id);
  if (!loc) throw new Error("Stock location not found.");

  // Deactivation safety checks
  if (input.status === "INACTIVE" && loc.status === "ACTIVE") {
    if (loc.type === "RETAIL") {
      throw new Error("The active Retail Shop location cannot be deactivated.");
    }

    const [stockRemaining, pendingTransfers, activeAudits] = await Promise.all([
      WarehouseStock.findOne({
        locationId: loc._id,
        $or: [{ quantity: { $gt: 0 } }, { inTransitQuantity: { $gt: 0 } }],
      }).lean(),
      StockTransfer.findOne({
        $or: [{ sourceLocationId: loc._id }, { destinationLocationId: loc._id }],
        status: { $in: ["DRAFT", "APPROVED", "DISPATCHED", "PARTIALLY_RECEIVED"] },
      }).lean(),
      StockCountSession.findOne({
        locationId: loc._id,
        status: { $in: ["DRAFT", "SUBMITTED"] },
      }).lean(),
    ]);

    if (stockRemaining) {
      throw new Error(
        `Cannot deactivate '${loc.name}': it still holds available or in-transit stock. Transfer or adjust stock to zero first.`
      );
    }
    if (pendingTransfers) {
      throw new Error(
        `Cannot deactivate '${loc.name}': it has unresolved transfer '${pendingTransfers.transferNumber}'.`
      );
    }
    if (activeAudits) {
      throw new Error(
        `Cannot deactivate '${loc.name}': audit session '${activeAudits.sessionNumber}' is still open.`
      );
    }
  }

  if (input.name !== undefined) loc.name = input.name.trim();
  if (input.address !== undefined) loc.address = input.address.trim();
  if (input.contactPerson !== undefined) loc.contactPerson = input.contactPerson.trim();
  if (input.contactNumber !== undefined) loc.contactNumber = input.contactNumber.trim();
  if (input.capacity !== undefined) loc.capacity = input.capacity;
  if (input.capacityUnit !== undefined) loc.capacityUnit = input.capacityUnit.trim().toUpperCase();
  if (input.notes !== undefined) loc.notes = input.notes.trim();
  if (input.status !== undefined) loc.status = input.status;

  await loc.save();

  await logAuditEvent({
    userId: actor.id,
    userName: actor.name,
    action: (input.status ? "STOCK_LOCATION_STATUS_CHANGED" : "STOCK_LOCATION_UPDATED") as any,
    targetUserId: loc._id.toString(),
    targetUserName: loc.name,
    details: { code: loc.code, status: loc.status },
    ipAddress: actor.ip,
  });

  return loc.toJSON() as unknown as IStockLocation;
}

// ============================================================================
// 2. WAREHOUSE STOCK & BATCHES
// ============================================================================

export async function getWarehouseStockList(filters?: {
  locationId?: string;
  search?: string;
  categoryId?: string;
  batchNumber?: string;
  expiryBucket?: string;
  includeRetail?: boolean;
}) {
  await connectDB();

  const locQuery: Record<string, unknown> = { status: "ACTIVE" };
  if (!filters?.includeRetail) locQuery.type = "WAREHOUSE";
  const locations = await StockLocation.find(locQuery).lean();
  const locMap = new Map(locations.map((l) => [l._id.toString(), l]));

  if (locations.length === 0) {
    return { items: [], valuationByUnit: [] };
  }

  const stockMatch: Record<string, unknown> = {
    $or: [{ quantity: { $gt: 0 } }, { inTransitQuantity: { $gt: 0 } }],
  };

  if (filters?.locationId && mongoose.Types.ObjectId.isValid(filters.locationId)) {
    stockMatch.locationId = new mongoose.Types.ObjectId(filters.locationId);
  } else {
    stockMatch.locationId = { $in: locations.map((l) => l._id) };
  }

  const rows = await WarehouseStock.find(stockMatch).lean();
  if (rows.length === 0) {
    return { items: [], valuationByUnit: [] };
  }

  const prodIds = [...new Set(rows.map((r) => r.productId.toString()))].map(
    (id) => new mongoose.Types.ObjectId(id)
  );
  const batchIds = [...new Set(rows.map((r) => r.batchId.toString()))].map(
    (id) => new mongoose.Types.ObjectId(id)
  );

  const [products, batches, categories] = await Promise.all([
    Product.find({ _id: { $in: prodIds } }).lean(),
    Batch.find({ _id: { $in: batchIds } }).lean(),
    Category.find({}).select("name").lean(),
  ]);

  const prodMap = new Map(products.map((p) => [p._id.toString(), p]));
  const batchMap = new Map(batches.map((b) => [b._id.toString(), b]));
  const catMap = new Map(categories.map((c) => [c._id.toString(), c.name]));

  const now = new Date();
  const results: any[] = [];
  const unitBuckets = new Map<string, { unit: string; available: number; inTransit: number; valuation: number }>();

  for (const r of rows) {
    const loc = locMap.get(r.locationId.toString());
    const prod = prodMap.get(r.productId.toString());
    const batch = batchMap.get(r.batchId.toString());
    if (!loc || !prod || !batch) continue;

    if (filters?.categoryId && prod.categoryId?.toString() !== filters.categoryId) continue;
    if (
      filters?.batchNumber?.trim() &&
      !batch.batchNumber.toLowerCase().includes(filters.batchNumber.trim().toLowerCase())
    ) {
      continue;
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      const matchSearch =
        prod.name.toLowerCase().includes(q) ||
        prod.sku.toLowerCase().includes(q) ||
        (prod.brand || "").toLowerCase().includes(q) ||
        batch.batchNumber.toLowerCase().includes(q);
      if (!matchSearch) continue;
    }

    let expiryStatus = "NO_EXPIRY";
    let daysRemaining: number | null = null;
    if (batch.expiryDate) {
      const toIstYmd = (d: Date) =>
        new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Kolkata",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(d);
      const [ty, tm, td] = toIstYmd(now).split("-").map(Number);
      const [ey, em, ed] = toIstYmd(new Date(batch.expiryDate)).split("-").map(Number);
      daysRemaining = Math.ceil((Date.UTC(ey, em - 1, ed) - Date.UTC(ty, tm - 1, td)) / (1000 * 60 * 60 * 24));
      if (daysRemaining < 0) expiryStatus = "EXPIRED";
      else if (daysRemaining <= 7) expiryStatus = "EXPIRING_7D";
      else if (daysRemaining <= 30) expiryStatus = "EXPIRING_30D";
      else if (daysRemaining <= 60) expiryStatus = "EXPIRING_60D";
      else expiryStatus = "VALID";
    }

    if (filters?.expiryBucket && filters.expiryBucket !== "ALL") {
      if (filters.expiryBucket !== expiryStatus) continue;
    }

    const unitCost = round2(batch.purchasePrice ?? prod.purchasePrice ?? 0);
    const availableQty = round2(r.quantity || 0);
    const inTransitQty = round2(r.inTransitQuantity || 0);
    const valuation = round2(availableQty * unitCost);

    results.push({
      id: r._id.toString(),
      locationId: loc._id.toString(),
      locationName: loc.name,
      locationCode: loc.code,
      locationType: loc.type,
      productId: prod._id.toString(),
      productName: prod.name,
      sku: prod.sku,
      brand: prod.brand,
      categoryName: catMap.get(prod.categoryId?.toString() || "") || "General",
      batchId: batch._id.toString(),
      batchNumber: batch.batchNumber,
      expiryDate: batch.expiryDate ? new Date(batch.expiryDate).toISOString() : undefined,
      expiryStatus,
      daysRemaining,
      unit: r.unit || prod.primaryUnit,
      availableQuantity: availableQty,
      inTransitQuantity: inTransitQty,
      unitCost,
      valuation,
    });

    const uKey = r.unit || prod.primaryUnit;
    const prev = unitBuckets.get(uKey) || { unit: uKey, available: 0, inTransit: 0, valuation: 0 };
    prev.available = round2(prev.available + availableQty);
    prev.inTransit = round2(prev.inTransit + inTransitQty);
    prev.valuation = round2(prev.valuation + valuation);
    unitBuckets.set(uKey, prev);
  }

  return {
    items: results,
    valuationByUnit: Array.from(unitBuckets.values()),
  };
}

// ============================================================================
// 3. WAREHOUSE DASHBOARD
// ============================================================================

export async function getWarehouseDashboard(filters?: {
  locationId?: string;
  startDate?: string;
  endDate?: string;
}) {
  await connectDB();

  const [warehouses, stockResult, purchases, transfers] = await Promise.all([
    StockLocation.find({ type: "WAREHOUSE", status: "ACTIVE" }).sort({ name: 1 }).lean(),
    getWarehouseStockList({ locationId: filters?.locationId, includeRetail: false }),
    Purchase.find({ status: { $in: ["PENDING_RECEIPT", "PARTIALLY_RECEIVED", "RECEIVED"] } })
      .sort({ updatedAt: -1 })
      .limit(40)
      .lean(),
    StockTransfer.find(
      filters?.locationId && mongoose.Types.ObjectId.isValid(filters.locationId)
        ? {
            $or: [
              { sourceLocationId: new mongoose.Types.ObjectId(filters.locationId) },
              { destinationLocationId: new mongoose.Types.ObjectId(filters.locationId) },
            ],
          }
        : {}
    )
      .sort({ createdAt: -1 })
      .limit(30)
      .lean(),
  ]);

  const distinctProducts = new Set(stockResult.items.map((i) => i.productId)).size;
  const totalValuation = round2(
    stockResult.items.reduce((sum, i) => sum + (i.valuation || 0), 0)
  );

  // Unit-separated warehouse stock summary
  const warehouseSummaryMap = new Map<
    string,
    {
      locationId: string;
      name: string;
      code: string;
      distinctProducts: Set<string>;
      valuation: number;
      byUnit: Record<string, number>;
    }
  >();

  for (const w of warehouses) {
    warehouseSummaryMap.set(w._id.toString(), {
      locationId: w._id.toString(),
      name: w.name,
      code: w.code,
      distinctProducts: new Set(),
      valuation: 0,
      byUnit: {},
    });
  }

  for (const item of stockResult.items) {
    const entry = warehouseSummaryMap.get(item.locationId);
    if (!entry) continue;
    entry.distinctProducts.add(item.productId);
    entry.valuation = round2(entry.valuation + item.valuation);
    entry.byUnit[item.unit] = round2((entry.byUnit[item.unit] || 0) + item.availableQuantity);
  }

  const pendingInwards = purchases.filter(
    (p) => p.status === "PENDING_RECEIPT" || p.status === "PARTIALLY_RECEIVED"
  );

  const recentInwards: any[] = [];
  for (const p of purchases) {
    for (const r of p.receipts || []) {
      if (filters?.startDate && new Date(r.receiptDate) < new Date(filters.startDate)) continue;
      if (filters?.endDate && new Date(r.receiptDate) > new Date(filters.endDate)) continue;
      recentInwards.push({
        purchaseId: p._id.toString(),
        purchaseNumber: p.purchaseNumber,
        receiptNumber: r.receiptNumber,
        supplierName: p.supplierSnapshot?.name || "",
        destinationLocationName: r.destinationLocationName || "Retail / Legacy",
        receiptDate: r.receiptDate,
        totalValue: r.totalRecognizedValue,
        itemCount: (r.items || []).length,
      });
    }
  }
  recentInwards.sort(
    (a, b) => new Date(b.receiptDate).getTime() - new Date(a.receiptDate).getTime()
  );

  const awaitingDispatch = transfers.filter((t) => t.status === "APPROVED").length;
  const inTransitCount = transfers.filter(
    (t) => t.status === "DISPATCHED" || t.status === "PARTIALLY_RECEIVED"
  ).length;
  const awaitingReceipt = transfers.filter(
    (t) => t.status === "DISPATCHED" || t.status === "PARTIALLY_RECEIVED"
  ).length;

  const expiryAlerts = stockResult.items.filter(
    (i) =>
      i.expiryStatus === "EXPIRED" ||
      i.expiryStatus === "EXPIRING_7D" ||
      i.expiryStatus === "EXPIRING_30D"
  );

  // Low-stock alerts per product in warehouses
  const productTotals = new Map<string, { name: string; unit: string; qty: number }>();
  for (const item of stockResult.items) {
    const prev = productTotals.get(item.productId) || {
      name: item.productName,
      unit: item.unit,
      qty: 0,
    };
    prev.qty = round2(prev.qty + item.availableQuantity);
    productTotals.set(item.productId, prev);
  }
  const lowStockAlerts = Array.from(productTotals.entries())
    .filter(([, v]) => v.qty > 0 && v.qty <= 10)
    .map(([productId, v]) => ({ productId, ...v }));

  return {
    kpis: {
      activeWarehouses: warehouses.length,
      distinctProducts,
      totalValuation,
      valuationByUnit: stockResult.valuationByUnit,
      pendingInwardsCount: pendingInwards.length,
      transfersAwaitingDispatch: awaitingDispatch,
      transfersInTransit: inTransitCount,
      transfersAwaitingReceipt: awaitingReceipt,
      expiryAlertsCount: expiryAlerts.length,
      lowStockAlertsCount: lowStockAlerts.length,
    },
    warehouseSummary: Array.from(warehouseSummaryMap.values()).map((w) => ({
      locationId: w.locationId,
      name: w.name,
      code: w.code,
      distinctProducts: w.distinctProducts.size,
      valuation: w.valuation,
      stockByUnit: Object.entries(w.byUnit).map(([unit, qty]) => ({ unit, qty })),
    })),
    recentInwards: recentInwards.slice(0, 6),
    recentTransfers: transfers.slice(0, 6).map((t) => ({
      id: t._id.toString(),
      transferNumber: t.transferNumber,
      sourceName: t.sourceLocationSnapshot?.name,
      destinationName: t.destinationLocationSnapshot?.name,
      status: t.status,
      itemCount: t.items.length,
      transferDate: t.transferDate,
    })),
    pendingTransferActions: transfers
      .filter((t) =>
        ["DRAFT", "APPROVED", "DISPATCHED", "PARTIALLY_RECEIVED"].includes(t.status)
      )
      .slice(0, 6)
      .map((t) => ({
        id: t._id.toString(),
        transferNumber: t.transferNumber,
        sourceName: t.sourceLocationSnapshot?.name,
        destinationName: t.destinationLocationSnapshot?.name,
        status: t.status,
        transferDate: t.transferDate,
      })),
    expiryAlerts: expiryAlerts.slice(0, 8),
    lowStockAlerts: lowStockAlerts.slice(0, 8),
  };
}

// ============================================================================
// 4. STOCK TRANSFERS (W2W, W2R, R2W)
// ============================================================================

export async function listTransfers(filters?: {
  status?: string;
  locationId?: string;
  search?: string;
}) {
  await connectDB();
  const query: Record<string, unknown> = {};
  if (filters?.status && filters.status !== "ALL") query.status = filters.status;
  if (filters?.locationId && mongoose.Types.ObjectId.isValid(filters.locationId)) {
    const locId = new mongoose.Types.ObjectId(filters.locationId);
    query.$or = [{ sourceLocationId: locId }, { destinationLocationId: locId }];
  }
  if (filters?.search?.trim()) {
    const q = filters.search.trim();
    query.transferNumber = { $regex: q, $options: "i" };
  }

  const transfers = await StockTransfer.find(query).sort({ createdAt: -1 }).limit(100).lean();
  return transfers.map((t) => ({
    ...t,
    id: t._id.toString(),
    _id: t._id.toString(),
    sourceLocationId: t.sourceLocationId.toString(),
    destinationLocationId: t.destinationLocationId.toString(),
  }));
}

export async function createTransfer(
  input: {
    sourceLocationId: string;
    destinationLocationId: string;
    transferDate?: string;
    notes?: string;
    items: Array<{ productId: string; batchId: string; requestedQty: number }>;
  },
  actor: ActorContext
): Promise<IStockTransfer> {
  await connectDB();

  const batchIdSet = new Set(input.items.map((i) => i.batchId));
  if (batchIdSet.size !== input.items.length) {
    throw new Error("Duplicate batchId entries are not allowed in a single transfer.");
  }

  const session = await mongoose.startSession();
  let result: IStockTransfer | null = null;

  try {
    await session.withTransaction(async () => {
      const source = await StockLocation.findById(input.sourceLocationId).session(session);
      const dest = await StockLocation.findById(input.destinationLocationId).session(session);

      if (!source || source.status !== "ACTIVE") {
        throw new Error("Source location is missing or inactive.");
      }
      if (!dest || dest.status !== "ACTIVE") {
        throw new Error("Destination location is missing or inactive.");
      }
      if (source._id.equals(dest._id)) {
        throw new Error("Source and destination locations must be different.");
      }

      const transferItems = [];
      for (const line of input.items) {
        const prod = await Product.findById(line.productId).session(session).lean();
        const batch = await Batch.findById(line.batchId).session(session).lean();
        const srcStock = await WarehouseStock.findOne({
          locationId: source._id,
          batchId: new mongoose.Types.ObjectId(line.batchId),
        })
          .session(session)
          .lean();

        if (!prod) throw new Error("Selected product not found.");
        if (!batch) throw new Error("Selected batch not found.");
        if (!srcStock || round2(srcStock.quantity) < round2(line.requestedQty)) {
          throw new Error(
            `Insufficient stock for '${prod.name}' (Batch ${batch.batchNumber}) at ${source.name}. Available: ${srcStock?.quantity || 0} ${prod.primaryUnit}.`
          );
        }

        transferItems.push({
          productId: prod._id,
          productSnapshot: {
            name: prod.name,
            sku: prod.sku,
            primaryUnit: prod.primaryUnit,
          },
          batchId: batch._id,
          batchNumber: batch.batchNumber,
          unit: prod.primaryUnit,
          unitCost: round2(batch.purchasePrice ?? prod.purchasePrice ?? 0),
          expiryDate: batch.expiryDate,
          requestedQty: round2(line.requestedQty),
          dispatchedQty: 0,
          receivedQty: 0,
          discrepancyQty: 0,
          discrepancyType: "NONE" as const,
          discrepancyResolved: true,
        });
      }

      const transferNumber = await generateTransferNumber(session);
      const [created] = await StockTransfer.create(
        [
          {
            transferNumber,
            sourceLocationId: source._id,
            sourceLocationSnapshot: { name: source.name, code: source.code, type: source.type },
            destinationLocationId: dest._id,
            destinationLocationSnapshot: { name: dest.name, code: dest.code, type: dest.type },
            transferDate: input.transferDate ? new Date(input.transferDate) : new Date(),
            status: "DRAFT",
            items: transferItems,
            notes: input.notes?.trim(),
            createdById: new mongoose.Types.ObjectId(actor.id),
            createdByName: actor.name,
            auditHistory: [
              {
                action: "TRANSFER_CREATED",
                actorId: actor.id,
                actorName: actor.name,
                timestamp: new Date(),
                notes: input.notes?.trim(),
              },
            ],
          },
        ],
        { session }
      );

      await logAuditEvent({
        userId: actor.id,
        userName: actor.name,
        action: "TRANSFER_CREATED" as any,
        details: {
          transferNumber,
          from: source.code,
          to: dest.code,
          itemCount: transferItems.length,
        },
        ipAddress: actor.ip,
        session,
      });

      result = created.toJSON() as unknown as IStockTransfer;
    });

    return result!;
  } finally {
    await session.endSession();
  }
}

export async function approveTransfer(transferId: string, actor: ActorContext) {
  await connectDB();
  const session = await mongoose.startSession();
  let result: any = null;

  try {
    await session.withTransaction(async () => {
      const existing = await StockTransfer.findById(transferId).session(session);
      if (!existing) throw new Error("Transfer not found.");
      if (existing.status !== "DRAFT") {
        throw new Error(`Only DRAFT transfers can be approved (current: ${existing.status}).`);
      }

      const trf = await StockTransfer.findOneAndUpdate(
        { _id: transferId, status: "DRAFT" },
        {
          $set: {
            status: "APPROVED",
            approvedById: new mongoose.Types.ObjectId(actor.id),
            approvedByName: actor.name,
            approvedAt: new Date(),
          },
          $push: {
            auditHistory: {
              action: "TRANSFER_APPROVED",
              actorId: actor.id,
              actorName: actor.name,
              timestamp: new Date(),
            },
          },
        },
        { new: true, session }
      );

      if (!trf) {
        throw new Error("Transfer status changed concurrently and could not be approved.");
      }

      await logAuditEvent({
        userId: actor.id,
        userName: actor.name,
        action: "TRANSFER_APPROVED" as any,
        details: { transferNumber: trf.transferNumber },
        ipAddress: actor.ip,
        session,
      });

      result = trf.toJSON();
    });

    return result;
  } finally {
    await session.endSession();
  }
}

export async function dispatchTransfer(
  transferId: string,
  input: {
    idempotencyKey?: string;
    notes?: string;
    items?: Array<{ batchId: string; dispatchedQty: number }>;
  },
  actor: ActorContext
) {
  await connectDB();
  const session = await mongoose.startSession();
  let result: any = null;

  try {
    await session.withTransaction(async () => {
      const trf = await StockTransfer.findById(transferId).session(session);
      if (!trf) throw new Error("Transfer not found.");

      if (
        input.idempotencyKey &&
        trf.dispatchIdempotencyKey &&
        trf.dispatchIdempotencyKey === input.idempotencyKey
      ) {
        result = trf.toJSON();
        return;
      }

      if (trf.status !== "APPROVED") {
        throw new Error(
          `Transfer '${trf.transferNumber}' must be APPROVED before dispatch (current: ${trf.status}).`
        );
      }

      const overrideItems = input.items || [];
      if (new Set(overrideItems.map((i) => i.batchId)).size !== overrideItems.length) {
        throw new Error("Duplicate batchId entries are not allowed in dispatch items.");
      }

      const transferBatchIds = new Set(trf.items.map((i) => i.batchId.toString()));
      for (const ov of overrideItems) {
        if (!transferBatchIds.has(ov.batchId)) {
          throw new Error(`Batch '${ov.batchId}' does not belong to transfer '${trf.transferNumber}'.`);
        }
      }

      const overrideMap = new Map(
        overrideItems.map((i) => [i.batchId, round2(i.dispatchedQty)])
      );

      for (const item of trf.items) {
        const dispatchQty = overrideMap.get(item.batchId.toString()) ?? item.requestedQty;
        if (dispatchQty <= 0) {
          throw new Error(`Dispatched quantity must be > 0 for ${item.productSnapshot.name}.`);
        }
        if (dispatchQty > item.requestedQty) {
          throw new Error(
            `Dispatched quantity (${dispatchQty}) cannot exceed requested quantity (${item.requestedQty}) for ${item.productSnapshot.name}.`
          );
        }

        const srcBefore = await WarehouseStock.findOne({
          locationId: trf.sourceLocationId,
          batchId: item.batchId,
        })
          .select("quantity")
          .session(session)
          .lean();
        const prevQty = round2(srcBefore?.quantity || 0);

        // Move from source available balance -> source inTransitQuantity atomically
        const wsAfter = await adjustLocationStock({
          locationId: trf.sourceLocationId,
          productId: item.productId,
          batchId: item.batchId,
          deltaAvailable: -dispatchQty,
          deltaInTransit: dispatchQty,
          unit: item.unit,
          session,
        });

        item.dispatchedQty = dispatchQty;

        // Audit movement entry
        const adjNumber = await generateAdjustmentNumber(session);
        await StockAdjustment.create(
          [
            {
              adjustmentNumber: adjNumber,
              date: new Date(),
              productId: item.productId,
              productSnapshot: item.productSnapshot,
              batchId: item.batchId,
              batchNumber: item.batchNumber,
              type: "DECREASE",
              previousQuantity: prevQty,
              adjustmentQuantity: dispatchQty,
              newQuantity: round2(wsAfter?.quantity ?? Math.max(0, prevQty - dispatchQty)),
              reason: "TRANSFER_DISPATCH",
              explanation: `Dispatched ${dispatchQty} ${item.unit} from ${trf.sourceLocationSnapshot.name} to ${trf.destinationLocationSnapshot.name} (${trf.transferNumber})`,
              enteredQuantity: dispatchQty,
              enteredUnit: item.unit,
              unitCost: item.unitCost,
              totalValue: round2(dispatchQty * item.unitCost),
              locationId: trf.sourceLocationId,
              locationName: trf.sourceLocationSnapshot.name,
              sourceLocationId: trf.sourceLocationId,
              destinationLocationId: trf.destinationLocationId,
              transferId: trf._id,
              transferNumber: trf.transferNumber,
              createdById: new mongoose.Types.ObjectId(actor.id),
              createdByName: actor.name,
            },
          ],
          { session }
        );
      }

      trf.status = "DISPATCHED";
      trf.dispatchedById = new mongoose.Types.ObjectId(actor.id);
      trf.dispatchedByName = actor.name;
      trf.dispatchedAt = new Date();
      if (input.idempotencyKey) trf.dispatchIdempotencyKey = input.idempotencyKey;
      trf.auditHistory.push({
        action: "TRANSFER_DISPATCHED",
        actorId: actor.id,
        actorName: actor.name,
        timestamp: new Date(),
        notes: input.notes,
      });

      await trf.save({ session });

      await logAuditEvent({
        userId: actor.id,
        userName: actor.name,
        action: "TRANSFER_DISPATCHED" as any,
        details: { transferNumber: trf.transferNumber },
        ipAddress: actor.ip,
        session,
      });

      result = trf.toJSON();
    });

    return result;
  } finally {
    await session.endSession();
  }
}

export async function receiveTransfer(
  transferId: string,
  input: {
    idempotencyKey?: string;
    notes?: string;
    items: Array<{
      batchId: string;
      receivedQty: number;
      discrepancyType?: "NONE" | "SHORTAGE" | "EXCESS" | "DAMAGED";
      discrepancyNotes?: string;
    }>;
  },
  actor: ActorContext
) {
  await connectDB();
  const session = await mongoose.startSession();
  let result: any = null;

  try {
    await session.withTransaction(async () => {
      const trf = await StockTransfer.findById(transferId).session(session);
      if (!trf) throw new Error("Transfer not found.");

      if (input.idempotencyKey && trf.receiptIdempotencyKeys.includes(input.idempotencyKey)) {
        result = trf.toJSON();
        return;
      }

      if (trf.status !== "DISPATCHED" && trf.status !== "PARTIALLY_RECEIVED") {
        throw new Error(
          `Transfer '${trf.transferNumber}' is ${trf.status} and cannot receive goods.`
        );
      }

      if (new Set(input.items.map((i) => i.batchId)).size !== input.items.length) {
        throw new Error("Duplicate batchId entries are not allowed in receipt items.");
      }

      const receiveMap = new Map(input.items.map((i) => [i.batchId, i]));
      let allReconciled = true;

      for (const item of trf.items) {
        const recInput = receiveMap.get(item.batchId.toString());
        if (!recInput) {
          if (item.receivedQty < item.dispatchedQty || !item.discrepancyResolved) {
            allReconciled = false;
          }
          continue;
        }

        const newlyReceived = round2(recInput.receivedQty);
        const remainingInTransit = round2(Math.max(0, item.dispatchedQty - item.receivedQty));
        const clearFromTransit = Math.min(remainingInTransit, newlyReceived);

        if (clearFromTransit > 0) {
          await adjustLocationStock({
            locationId: trf.sourceLocationId,
            productId: item.productId,
            batchId: item.batchId,
            deltaAvailable: 0,
            deltaInTransit: -clearFromTransit,
            unit: item.unit,
            session,
          });
        }

        if (newlyReceived > 0) {
          const destBefore = await WarehouseStock.findOne({
            locationId: trf.destinationLocationId,
            batchId: item.batchId,
          })
            .select("quantity")
            .session(session)
            .lean();
          const prevDestQty = round2(destBefore?.quantity || 0);

          const wsAfter = await adjustLocationStock({
            locationId: trf.destinationLocationId,
            productId: item.productId,
            batchId: item.batchId,
            deltaAvailable: newlyReceived,
            deltaInTransit: 0,
            unit: item.unit,
            session,
          });

          const adjNumber = await generateAdjustmentNumber(session);
          await StockAdjustment.create(
            [
              {
                adjustmentNumber: adjNumber,
                date: new Date(),
                productId: item.productId,
                productSnapshot: item.productSnapshot,
                batchId: item.batchId,
                batchNumber: item.batchNumber,
                type: "INCREASE",
                previousQuantity: prevDestQty,
                adjustmentQuantity: newlyReceived,
                newQuantity: round2(wsAfter?.quantity ?? prevDestQty + newlyReceived),
                reason: "TRANSFER_RECEIPT",
                explanation: `Received ${newlyReceived} ${item.unit} at ${trf.destinationLocationSnapshot.name} from ${trf.sourceLocationSnapshot.name} (${trf.transferNumber})`,
                enteredQuantity: newlyReceived,
                enteredUnit: item.unit,
                unitCost: item.unitCost,
                totalValue: round2(newlyReceived * item.unitCost),
                locationId: trf.destinationLocationId,
                locationName: trf.destinationLocationSnapshot.name,
                sourceLocationId: trf.sourceLocationId,
                destinationLocationId: trf.destinationLocationId,
                transferId: trf._id,
                transferNumber: trf.transferNumber,
                createdById: new mongoose.Types.ObjectId(actor.id),
                createdByName: actor.name,
              },
            ],
            { session }
          );
        }

        item.receivedQty = round2(item.receivedQty + newlyReceived);
        const diff = round2(item.dispatchedQty - item.receivedQty);

        if (diff !== 0 || (recInput.discrepancyType && recInput.discrepancyType !== "NONE")) {
          const resolvedType =
            recInput.discrepancyType && recInput.discrepancyType !== "NONE"
              ? recInput.discrepancyType
              : diff > 0
              ? "SHORTAGE"
              : "EXCESS";
          item.discrepancyQty =
            diff !== 0 ? Math.abs(diff) : newlyReceived > 0 ? newlyReceived : item.dispatchedQty;
          item.discrepancyType = resolvedType;
          item.discrepancyNotes = recInput.discrepancyNotes;
          item.discrepancyResolved = false;
          allReconciled = false;
        } else {
          item.discrepancyQty = 0;
          item.discrepancyType = "NONE";
          item.discrepancyResolved = true;
        }
      }

      trf.status = allReconciled ? "RECEIVED" : "PARTIALLY_RECEIVED";
      trf.receivedById = new mongoose.Types.ObjectId(actor.id);
      trf.receivedByName = actor.name;
      trf.receivedAt = new Date();
      if (input.idempotencyKey) trf.receiptIdempotencyKeys.push(input.idempotencyKey);
      trf.auditHistory.push({
        action: allReconciled ? "TRANSFER_RECEIVED" : "TRANSFER_PARTIAL_OR_DISCREPANCY",
        actorId: actor.id,
        actorName: actor.name,
        timestamp: new Date(),
        notes: input.notes,
      });

      await trf.save({ session });

      await logAuditEvent({
        userId: actor.id,
        userName: actor.name,
        action: "TRANSFER_RECEIVED" as any,
        details: { transferNumber: trf.transferNumber, status: trf.status },
        ipAddress: actor.ip,
        session,
      });

      result = trf.toJSON();
    });

    return result;
  } finally {
    await session.endSession();
  }
}

export async function resolveTransferDiscrepancy(
  transferId: string,
  input: { batchId: string; resolutionNotes: string; writeOffShortage?: boolean },
  actor: ActorContext
) {
  await connectDB();
  const session = await mongoose.startSession();
  let result: any = null;
  const shouldWriteOff = input.writeOffShortage ?? true;

  try {
    await session.withTransaction(async () => {
      const trf = await StockTransfer.findById(transferId).session(session);
      if (!trf) throw new Error("Transfer not found.");
      if (trf.status !== "PARTIALLY_RECEIVED" && trf.status !== "DISPATCHED") {
        throw new Error(
          `Discrepancies can only be resolved when transfer is DISPATCHED or PARTIALLY_RECEIVED (current: ${trf.status}).`
        );
      }

      const item = trf.items.find((i) => i.batchId.toString() === input.batchId);
      if (!item) throw new Error("Transfer line not found.");
      if (item.discrepancyResolved) throw new Error("Discrepancy is already resolved.");

      const remainingTransit = round2(Math.max(0, item.dispatchedQty - item.receivedQty));
      if (remainingTransit > 0) {
        const srcBefore = await WarehouseStock.findOne({
          locationId: trf.sourceLocationId,
          batchId: item.batchId,
        })
          .select("quantity")
          .session(session)
          .lean();
        const prevSrcQty = round2(srcBefore?.quantity || 0);

        // Clear remaining in-transit balance on source location
        const wsAfter = await adjustLocationStock({
          locationId: trf.sourceLocationId,
          productId: item.productId,
          batchId: item.batchId,
          deltaAvailable: shouldWriteOff ? 0 : remainingTransit,
          deltaInTransit: -remainingTransit,
          unit: item.unit,
          session,
        });

        // Only log an INCREASE StockAdjustment if restoring unreceived stock back to source.
        // When writing off shortage (shouldWriteOff === true), dispatch already deducted available stock.
        if (!shouldWriteOff) {
          const adjNumber = await generateAdjustmentNumber(session);
          await StockAdjustment.create(
            [
              {
                adjustmentNumber: adjNumber,
                date: new Date(),
                productId: item.productId,
                productSnapshot: item.productSnapshot,
                batchId: item.batchId,
                batchNumber: item.batchNumber,
                type: "INCREASE",
                previousQuantity: prevSrcQty,
                adjustmentQuantity: remainingTransit,
                newQuantity: round2(wsAfter?.quantity ?? prevSrcQty + remainingTransit),
                reason: "TRANSFER_DISCREPANCY",
                explanation: `Restored ${remainingTransit} ${item.unit} (${item.discrepancyType}) to ${trf.sourceLocationSnapshot.name} for ${trf.transferNumber}: ${input.resolutionNotes}`,
                enteredQuantity: remainingTransit,
                enteredUnit: item.unit,
                unitCost: item.unitCost,
                totalValue: round2(remainingTransit * item.unitCost),
                locationId: trf.sourceLocationId,
                locationName: trf.sourceLocationSnapshot.name,
                transferId: trf._id,
                transferNumber: trf.transferNumber,
                createdById: new mongoose.Types.ObjectId(actor.id),
                createdByName: actor.name,
              },
            ],
            { session }
          );
        }
      } else if (item.discrepancyType === "DAMAGED" && shouldWriteOff && item.discrepancyQty > 0) {
        // Zero-difference DAMAGED discrepancy: damaged goods were received at destination and must be written off
        const destBefore = await WarehouseStock.findOne({
          locationId: trf.destinationLocationId,
          batchId: item.batchId,
        })
          .select("quantity")
          .session(session)
          .lean();
        const prevDestQty = round2(destBefore?.quantity || 0);
        const writeOffQty = round2(Math.min(prevDestQty, item.discrepancyQty));

        if (writeOffQty > 0) {
          const wsAfter = await adjustLocationStock({
            locationId: trf.destinationLocationId,
            productId: item.productId,
            batchId: item.batchId,
            deltaAvailable: -writeOffQty,
            deltaInTransit: 0,
            unit: item.unit,
            session,
          });

          const adjNumber = await generateAdjustmentNumber(session);
          await StockAdjustment.create(
            [
              {
                adjustmentNumber: adjNumber,
                date: new Date(),
                productId: item.productId,
                productSnapshot: item.productSnapshot,
                batchId: item.batchId,
                batchNumber: item.batchNumber,
                type: "DECREASE",
                previousQuantity: prevDestQty,
                adjustmentQuantity: writeOffQty,
                newQuantity: round2(wsAfter?.quantity ?? Math.max(0, prevDestQty - writeOffQty)),
                reason: "DAMAGED_GOODS",
                explanation: `Damaged transfer write-off (${writeOffQty} ${item.unit}) at ${trf.destinationLocationSnapshot.name} for ${trf.transferNumber}: ${input.resolutionNotes}`,
                enteredQuantity: writeOffQty,
                enteredUnit: item.unit,
                unitCost: item.unitCost,
                totalValue: round2(writeOffQty * item.unitCost),
                locationId: trf.destinationLocationId,
                locationName: trf.destinationLocationSnapshot.name,
                transferId: trf._id,
                transferNumber: trf.transferNumber,
                createdById: new mongoose.Types.ObjectId(actor.id),
                createdByName: actor.name,
              },
            ],
            { session }
          );
        }
      }

      item.discrepancyResolved = true;
      item.discrepancyNotes = input.resolutionNotes;

      const allResolved = trf.items.every((i) => i.discrepancyResolved);
      if (allResolved) {
        trf.status = "RECEIVED";
      }
      trf.auditHistory.push({
        action: "TRANSFER_DISCREPANCY_RESOLVED",
        actorId: actor.id,
        actorName: actor.name,
        timestamp: new Date(),
        notes: input.resolutionNotes,
      });

      await trf.save({ session });

      await logAuditEvent({
        userId: actor.id,
        userName: actor.name,
        action: "TRANSFER_DISCREPANCY_RESOLVED" as any,
        details: {
          transferNumber: trf.transferNumber,
          batchNumber: item.batchNumber,
          writeOffShortage: shouldWriteOff,
        },
        ipAddress: actor.ip,
        session,
      });

      result = trf.toJSON();
    });

    return result;
  } finally {
    await session.endSession();
  }
}

export async function cancelTransfer(
  transferId: string,
  reason: string,
  actor: ActorContext
) {
  await connectDB();
  const session = await mongoose.startSession();
  let result: any = null;

  try {
    await session.withTransaction(async () => {
      const existing = await StockTransfer.findById(transferId).session(session);
      if (!existing) throw new Error("Transfer not found.");
      if (existing.status !== "DRAFT" && existing.status !== "APPROVED") {
        throw new Error(
          `Only DRAFT or APPROVED transfers can be cancelled (current: ${existing.status}).`
        );
      }

      const trf = await StockTransfer.findOneAndUpdate(
        { _id: transferId, status: { $in: ["DRAFT", "APPROVED"] } },
        {
          $set: {
            status: "CANCELLED",
            cancelledById: new mongoose.Types.ObjectId(actor.id),
            cancelledByName: actor.name,
            cancelledAt: new Date(),
            cancelReason: reason,
          },
          $push: {
            auditHistory: {
              action: "TRANSFER_CANCELLED",
              actorId: actor.id,
              actorName: actor.name,
              timestamp: new Date(),
              notes: reason,
            },
          },
        },
        { new: true, session }
      );

      if (!trf) {
        throw new Error("Transfer status changed concurrently and could not be cancelled.");
      }

      await logAuditEvent({
        userId: actor.id,
        userName: actor.name,
        action: "TRANSFER_CANCELLED" as any,
        details: { transferNumber: trf.transferNumber, reason },
        ipAddress: actor.ip,
        session,
      });

      result = trf.toJSON();
    });

    return result;
  } finally {
    await session.endSession();
  }
}

// ============================================================================
// 5. WAREHOUSE STOCK AUDIT (SCOPED StockCountSession)
// ============================================================================

export async function listWarehouseAudits(locationId?: string) {
  await connectDB();
  const query: Record<string, unknown> = { locationId: { $exists: true, $ne: null } };
  if (locationId && mongoose.Types.ObjectId.isValid(locationId)) {
    query.locationId = new mongoose.Types.ObjectId(locationId);
  }
  const sessions = await StockCountSession.find(query).sort({ createdAt: -1 }).limit(50).lean();
  return sessions.map((s) => ({
    ...s,
    id: s._id.toString(),
    _id: s._id.toString(),
    locationId: s.locationId?.toString(),
  }));
}

export async function createWarehouseAudit(
  input: { locationId: string; title: string; notes?: string },
  actor: ActorContext
) {
  await connectDB();
  const session = await mongoose.startSession();
  let result: any = null;

  try {
    await session.withTransaction(async () => {
      const loc = await StockLocation.findById(input.locationId).session(session).lean();
      if (!loc || loc.status !== "ACTIVE") {
        throw new Error("Active warehouse location is required for stock audit.");
      }

      const stockRows = await WarehouseStock.find({
        locationId: loc._id,
        quantity: { $gte: 0 },
      })
        .session(session)
        .lean();

      const prodIds = [...new Set(stockRows.map((r) => r.productId.toString()))];
      const products = await Product.find({
        _id: { $in: prodIds.map((id) => new mongoose.Types.ObjectId(id)) },
        status: "ACTIVE",
      })
        .session(session)
        .lean();
      const prodMap = new Map(products.map((p) => [p._id.toString(), p]));

      const qtyByProduct = new Map<string, number>();
      for (const r of stockRows) {
        const pid = r.productId.toString();
        qtyByProduct.set(pid, round2((qtyByProduct.get(pid) || 0) + (r.quantity || 0)));
      }

      const items = Array.from(qtyByProduct.entries())
        .map(([pid, qty]) => {
          const prod = prodMap.get(pid);
          if (!prod) return null;
          return {
            productId: prod._id.toString(),
            productName: prod.name,
            sku: prod.sku,
            categoryName: "",
            unit: prod.primaryUnit,
            systemStockAtStart: qty,
            countedStock: qty,
            variance: 0,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      if (items.length === 0) {
        throw new Error(`No stock records found at '${loc.name}' to audit.`);
      }

      const sessionNumber = await generateAuditSessionNumber(session);
      const [created] = await StockCountSession.create(
        [
          {
            sessionNumber,
            title: input.title.trim(),
            locationId: loc._id,
            locationName: loc.name,
            status: "DRAFT",
            notes: input.notes?.trim(),
            items,
            createdById: new mongoose.Types.ObjectId(actor.id),
            createdByName: actor.name,
          },
        ],
        { session }
      );

      await logAuditEvent({
        userId: actor.id,
        userName: actor.name,
        action: "STOCK_COUNT_SESSION_CREATED" as any,
        details: { sessionNumber, locationName: loc.name, itemCount: items.length },
        ipAddress: actor.ip,
        session,
      });

      result = created.toJSON();
    });

    return result;
  } finally {
    await session.endSession();
  }
}

export async function updateAndSubmitWarehouseAudit(
  sessionId: string,
  input: {
    action: "save" | "submit";
    items: Array<{ productId: string; countedStock: number; notes?: string }>;
    notes?: string;
  },
  actor: ActorContext
) {
  await connectDB();
  const session = await mongoose.startSession();
  let result: any = null;

  try {
    await session.withTransaction(async () => {
      const doc = await StockCountSession.findById(sessionId).session(session);
      if (!doc) throw new Error("Audit session not found.");
      if (doc.status !== "DRAFT") {
        throw new Error(`Audit session is ${doc.status} and cannot be edited.`);
      }

      const updateMap = new Map(input.items.map((i) => [i.productId, i]));
      for (const item of doc.items) {
        const upd = updateMap.get(item.productId.toString());
        if (upd) {
          if (!Number.isFinite(upd.countedStock) || upd.countedStock < 0) {
            throw new Error(`Invalid countedStock for '${item.productName}'.`);
          }
          item.countedStock = round2(Math.max(0, upd.countedStock));
          item.variance = round2(item.countedStock - item.systemStockAtStart);
          if (upd.notes !== undefined) item.notes = upd.notes;
        }
      }
      if (input.notes !== undefined) doc.notes = input.notes.trim();

      if (input.action === "submit") {
        doc.status = "SUBMITTED";
        doc.submittedAt = new Date();
      }

      await doc.save({ session });

      if (input.action === "submit") {
        await logAuditEvent({
          userId: actor.id,
          userName: actor.name,
          action: "STOCK_COUNT_SESSION_SUBMITTED" as any,
          details: { sessionNumber: doc.sessionNumber, locationName: doc.locationName },
          ipAddress: actor.ip,
          session,
        });
      }

      result = doc.toJSON();
    });

    return result;
  } finally {
    await session.endSession();
  }
}

export async function approveOrRejectWarehouseAudit(
  sessionId: string,
  input: { decision: "APPROVE" | "REJECT"; approvalNotes?: string },
  actor: ActorContext
) {
  await connectDB();
  const session = await mongoose.startSession();
  let result: any = null;

  try {
    await session.withTransaction(async () => {
      const doc = await StockCountSession.findById(sessionId).session(session);
      if (!doc) throw new Error("Audit session not found.");
      if (doc.status !== "SUBMITTED") {
        throw new Error(`Only SUBMITTED audits can be approved/rejected (current: ${doc.status}).`);
      }

      if (input.decision === "REJECT") {
        doc.status = "REJECTED";
        doc.approvedById = new mongoose.Types.ObjectId(actor.id);
        doc.approvedByName = actor.name;
        doc.approvedAt = new Date();
        doc.approvalNotes = input.approvalNotes;
        await doc.save({ session });
        result = doc.toJSON();
        return;
      }

      if (!doc.locationId) {
        throw new Error("Audit session is missing target warehouse location.");
      }

      for (const item of doc.items) {
        // Stale movement detection against live WarehouseStock at this location
        const locBatches = await WarehouseStock.find({
          locationId: doc.locationId,
          productId: item.productId,
        })
          .populate("batchId")
          .session(session);

        const liveLocQty = round2(locBatches.reduce((sum, r) => sum + (r.quantity || 0), 0));
        if (liveLocQty !== round2(item.systemStockAtStart)) {
          throw new Error(
            `Stale count detected for '${item.productName}': stock changed from ${item.systemStockAtStart} to ${liveLocQty} after audit started. Start a fresh audit.`
          );
        }

        const variance = round2(item.variance || 0);
        if (variance === 0) continue;

        // Sort batches in FEFO order (expiring batches first, then oldest)
        const sortedBatches = [...locBatches].sort((a: any, b: any) => {
          const aExp = a.batchId?.expiryDate ? new Date(a.batchId.expiryDate).getTime() : Infinity;
          const bExp = b.batchId?.expiryDate ? new Date(b.batchId.expiryDate).getTime() : Infinity;
          if (aExp !== bExp) return aExp - bExp;
          return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
        });

        let remainingDelta = variance;
        if (remainingDelta > 0) {
          // Prefer most recent non-expired batch for positive variance
          const nonExpired =
            [...sortedBatches].reverse().find((ws: any) => ws.batchId?.status !== "EXPIRED") ||
            sortedBatches[0];

          if (nonExpired) {
            const batchDoc = nonExpired.batchId as any;
            const prevBatchQty = round2(nonExpired.quantity || 0);
            const wsAfter = await adjustLocationStock({
              locationId: doc.locationId,
              productId: item.productId,
              batchId: batchDoc._id || nonExpired.batchId,
              deltaAvailable: remainingDelta,
              unit: nonExpired.unit,
              session,
            });

            const adjNumber = await generateAdjustmentNumber(session);
            await StockAdjustment.create(
              [
                {
                  adjustmentNumber: adjNumber,
                  date: new Date(),
                  productId: item.productId,
                  productSnapshot: {
                    name: item.productName,
                    sku: item.sku,
                    primaryUnit: item.unit,
                  },
                  batchId: batchDoc._id || nonExpired.batchId,
                  batchNumber: batchDoc?.batchNumber,
                  type: "INCREASE",
                  previousQuantity: prevBatchQty,
                  adjustmentQuantity: remainingDelta,
                  newQuantity: round2(wsAfter?.quantity ?? prevBatchQty + remainingDelta),
                  reason: "PHYSICAL_CORRECTION",
                  explanation: `Warehouse audit ${doc.sessionNumber} (${doc.locationName}): ${input.approvalNotes || item.notes || "Physical count variance approved"}`,
                  locationId: doc.locationId,
                  locationName: doc.locationName,
                  createdById: new mongoose.Types.ObjectId(actor.id),
                  createdByName: actor.name,
                },
              ],
              { session }
            );
          }
        } else {
          for (const ws of sortedBatches) {
            if (remainingDelta >= 0) break;
            const batchDoc = ws.batchId as any;
            const prevBatchQty = round2(ws.quantity || 0);
            const deduct = round2(Math.min(prevBatchQty, Math.abs(remainingDelta)));
            if (deduct <= 0) continue;

            const wsAfter = await adjustLocationStock({
              locationId: doc.locationId,
              productId: item.productId,
              batchId: batchDoc._id || ws.batchId,
              deltaAvailable: -deduct,
              unit: ws.unit,
              session,
            });

            const adjNumber = await generateAdjustmentNumber(session);
            await StockAdjustment.create(
              [
                {
                  adjustmentNumber: adjNumber,
                  date: new Date(),
                  productId: item.productId,
                  productSnapshot: {
                    name: item.productName,
                    sku: item.sku,
                    primaryUnit: item.unit,
                  },
                  batchId: batchDoc._id || ws.batchId,
                  batchNumber: batchDoc?.batchNumber,
                  type: "DECREASE",
                  previousQuantity: prevBatchQty,
                  adjustmentQuantity: deduct,
                  newQuantity: round2(wsAfter?.quantity ?? Math.max(0, prevBatchQty - deduct)),
                  reason: "PHYSICAL_CORRECTION",
                  explanation: `Warehouse audit ${doc.sessionNumber} (${doc.locationName}): ${input.approvalNotes || item.notes || "Physical count variance approved"}`,
                  locationId: doc.locationId,
                  locationName: doc.locationName,
                  createdById: new mongoose.Types.ObjectId(actor.id),
                  createdByName: actor.name,
                },
              ],
              { session }
            );

            remainingDelta = round2(remainingDelta + deduct);
          }
        }
      }

      doc.status = "APPROVED";
      doc.approvedById = new mongoose.Types.ObjectId(actor.id);
      doc.approvedByName = actor.name;
      doc.approvedAt = new Date();
      doc.approvalNotes = input.approvalNotes;
      await doc.save({ session });

      await logAuditEvent({
        userId: actor.id,
        userName: actor.name,
        action: "STOCK_COUNT_SESSION_APPROVED" as any,
        details: { sessionNumber: doc.sessionNumber, locationName: doc.locationName },
        ipAddress: actor.ip,
        session,
      });

      result = doc.toJSON();
    });

    return result;
  } finally {
    await session.endSession();
  }
}

// ============================================================================
// 6. WAREHOUSE MOVEMENT HISTORY (READ-ONLY)
// ============================================================================

export async function getWarehouseMovements(filters?: {
  locationId?: string;
  movementType?: string;
  startDate?: string;
  endDate?: string;
}) {
  await connectDB();

  const hasValidLoc = Boolean(
    filters?.locationId && mongoose.Types.ObjectId.isValid(filters.locationId)
  );
  const locObjId = hasValidLoc ? new mongoose.Types.ObjectId(filters!.locationId!) : null;

  const dateFilter: Record<string, Date> = {};
  if (filters?.startDate) {
    dateFilter.$gte = /^\d{4}-\d{2}-\d{2}$/.test(filters.startDate.trim())
      ? new Date(`${filters.startDate.trim()}T00:00:00.000+05:30`)
      : new Date(filters.startDate);
  }
  if (filters?.endDate) {
    dateFilter.$lte = /^\d{4}-\d{2}-\d{2}$/.test(filters.endDate.trim())
      ? new Date(`${filters.endDate.trim()}T23:59:59.999+05:30`)
      : new Date(filters.endDate);
  }
  const hasDateFilter = Boolean(filters?.startDate || filters?.endDate);

  const adjQuery: Record<string, unknown> = {
    explanation: { $not: /^(Sales Return |Purchase Return )/ },
  };
  if (locObjId) adjQuery.locationId = locObjId;
  if (hasDateFilter) adjQuery.date = dateFilter;

  const purQuery: Record<string, unknown> = {
    status: { $in: ["RECEIVED", "PARTIALLY_RECEIVED"] },
  };
  if (locObjId) {
    purQuery.$or = [
      { "receipts.items.destinationLocationId": locObjId },
      { "receipts.destinationLocationId": locObjId },
    ];
  }
  if (hasDateFilter) purQuery.updatedAt = dateFilter;

  const saleQuery: Record<string, unknown> = {
    status: { $in: ["COMPLETED", "CANCELLED"] },
  };
  if (locObjId) saleQuery.locationId = locObjId;
  if (hasDateFilter) saleQuery.invoiceDate = dateFilter;

  const srQuery: Record<string, unknown> = { status: "APPROVED" };
  if (locObjId) srQuery.destinationLocationId = locObjId;
  if (hasDateFilter) srQuery.returnDate = dateFilter;

  const prQuery: Record<string, unknown> = { status: "APPROVED" };
  if (locObjId) prQuery.sourceLocationId = locObjId;
  if (hasDateFilter) prQuery.returnDate = dateFilter;

  const [retailLoc, adjustments, purchases, sales, salesReturns, purchaseReturns] =
    await Promise.all([
      getRetailLocation(),
      StockAdjustment.find(adjQuery).sort({ date: -1 }).limit(150).lean(),
      Purchase.find(purQuery).sort({ updatedAt: -1 }).limit(80).lean(),
      Sale.find(saleQuery).sort({ invoiceDate: -1 }).limit(80).lean(),
      SalesReturn.find(srQuery).sort({ returnDate: -1 }).limit(50).lean(),
      PurchaseReturn.find(prQuery).sort({ returnDate: -1 }).limit(50).lean(),
    ]);

  const retailLocIdStr = retailLoc?._id?.toString();
  const movements: any[] = [];

  for (const adj of adjustments) {
    movements.push({
      id: `adj-${adj._id.toString()}`,
      date: adj.date,
      productName: adj.productSnapshot.name,
      sku: adj.productSnapshot.sku,
      batchNumber: adj.batchNumber || "",
      movementType: adj.reason,
      direction: adj.type === "INCREASE" ? "IN" : "OUT",
      quantity: adj.adjustmentQuantity,
      unit: adj.productSnapshot.primaryUnit,
      reference: adj.transferNumber || adj.adjustmentNumber,
      sourceLocationName: adj.sourceLocationId ? adj.locationName : undefined,
      destinationLocationName: adj.destinationLocationId
        ? adj.locationName
        : adj.locationName || "Shop / Legacy",
      locationId: adj.locationId?.toString(),
      actorName: adj.createdByName,
      notes: adj.explanation,
    });
  }

  for (const pur of purchases) {
    const lineUnitMap = new Map<string, { unit: string; sku: string }>();
    for (const pItem of pur.items || []) {
      const key = (pItem as any)._id?.toString() || pItem.productId?.toString();
      if (key) {
        lineUnitMap.set(key, {
          unit: pItem.unit || pItem.productSnapshot?.primaryUnit || "PCS",
          sku: pItem.productSnapshot?.sku || "",
        });
      }
      if (pItem.productId) {
        lineUnitMap.set(pItem.productId.toString(), {
          unit: pItem.unit || pItem.productSnapshot?.primaryUnit || "PCS",
          sku: pItem.productSnapshot?.sku || "",
        });
      }
    }

    for (const r of pur.receipts || []) {
      (r.items || []).forEach((it: any, idx: number) => {
        if (!it.productId) return;
        const meta =
          lineUnitMap.get((it as any).itemId?.toString() || "") ||
          lineUnitMap.get(it.productId.toString());
        movements.push({
          id: `grn-${pur._id.toString()}-${r.receiptNumber}-${it.productId.toString()}-${idx}`,
          date: r.receiptDate || pur.purchaseDate,
          productName: it.productName || "Purchased Product",
          sku: meta?.sku || "",
          batchNumber: (it.batches || []).map((b: any) => b.batchNumber).join(", "),
          movementType: "PURCHASE_INWARD",
          direction: "IN",
          quantity: it.receivedQty,
          unit: meta?.unit || "PCS",
          reference: `${pur.purchaseNumber} / ${r.receiptNumber}`,
          sourceLocationName: pur.supplierSnapshot?.name || "Supplier",
          destinationLocationName:
            it.destinationLocationName || r.destinationLocationName || "Retail / Legacy",
          locationId: (it.destinationLocationId || r.destinationLocationId)?.toString(),
          actorName: r.receivedByName,
          notes: r.notes || `Supplier Inv: ${pur.supplierInvoiceNumber}`,
        });
      });
    }
  }

  for (const s of sales) {
    (s.items || []).forEach((it: any, idx: number) => {
      movements.push({
        id: `sale-${s._id.toString()}-${it.productId.toString()}-${idx}`,
        date: s.invoiceDate,
        productName: it.productSnapshot?.name || "Product",
        sku: it.productSnapshot?.sku || "",
        batchNumber: it.batchNumber || "",
        movementType: s.status === "CANCELLED" ? "SALE_CANCELLATION" : "SALE",
        direction: s.status === "CANCELLED" ? "IN" : "OUT",
        quantity: it.primaryQuantityDeducted ?? it.quantity,
        unit: it.productSnapshot?.primaryUnit || it.unit,
        reference: s.invoiceNumber,
        sourceLocationName: (s as any).locationName || "Retail Shop",
        destinationLocationName: s.customerSnapshot?.name || "Customer",
        locationId: (s as any).locationId?.toString() || retailLocIdStr,
        actorName: (s as any).createdByName || "Billing Staff",
        notes: s.status === "CANCELLED" ? "Sale cancelled" : "Counter sale",
      });
    });
  }

  for (const sr of salesReturns as any[]) {
    (sr.items || []).forEach((it: any, idx: number) => {
      const qty = it.returnQty ?? it.returnQuantity ?? it.quantity ?? 0;
      const isDamaged = sr.stockDisposition === "DAMAGED_NOT_RESALABLE";
      movements.push({
        id: `sr-${sr._id.toString()}-${it.productId.toString()}-${idx}`,
        date: sr.returnDate,
        productName: it.productSnapshot?.name || "Product",
        sku: it.productSnapshot?.sku || "",
        batchNumber: it.batchNumber || "",
        movementType: isDamaged ? "DAMAGED_GOODS" : "SALES_RETURN",
        direction: "IN",
        quantity: qty,
        unit: it.productSnapshot?.primaryUnit || it.unit || "PCS",
        reference: sr.returnNumber,
        sourceLocationName: sr.customerSnapshot?.name || "Customer",
        destinationLocationName: isDamaged
          ? "Damaged / Not Resalable"
          : sr.destinationLocationName || retailLoc?.name || "Retail Shop",
        locationId: sr.destinationLocationId?.toString() || retailLocIdStr,
        actorName: sr.createdByName,
        notes: sr.generalReason || sr.remarks || "Customer sales return",
      });
    });
  }

  for (const pr of purchaseReturns as any[]) {
    (pr.items || []).forEach((it: any, idx: number) => {
      const qty = it.returnQty ?? it.returnQuantity ?? it.quantity ?? 0;
      movements.push({
        id: `pr-${pr._id.toString()}-${it.productId?.toString() || it.productSnapshot?.name || "item"}-${idx}`,
        date: pr.returnDate,
        productName: it.productSnapshot?.name || it.productName || "Product",
        sku: it.productSnapshot?.sku || "",
        batchNumber: it.batchNumber || "",
        movementType: "PURCHASE_RETURN",
        direction: "OUT",
        quantity: qty,
        unit: it.productSnapshot?.primaryUnit || it.unit || "PCS",
        reference: pr.returnNumber,
        sourceLocationName: pr.sourceLocationName || "Warehouse / Shop",
        destinationLocationName: pr.supplierSnapshot?.name || "Supplier",
        locationId: pr.sourceLocationId?.toString(),
        actorName: pr.createdByName,
        notes: pr.generalReason || pr.remarks || "Supplier purchase return",
      });
    });
  }

  let filtered = movements;
  if (hasValidLoc) {
    filtered = filtered.filter((m) => m.locationId === filters!.locationId);
  }
  if (filters?.movementType && filters.movementType !== "ALL") {
    filtered = filtered.filter((m) => m.movementType === filters.movementType);
  }
  if (filters?.startDate) {
    const start = new Date(filters.startDate).getTime();
    filtered = filtered.filter((m) => new Date(m.date).getTime() >= start);
  }
  if (filters?.endDate) {
    const end = new Date(filters.endDate).getTime() + 86400000;
    filtered = filtered.filter((m) => new Date(m.date).getTime() <= end);
  }

  filtered.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  return filtered.slice(0, 150);
}

