import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { StockLocation, IStockLocationDocument } from "@/models/stock-location";
import { Settings } from "@/models/settings";
import { isBatchExpired } from "@/lib/expiry";
import { WarehouseStock } from "@/models/warehouse-stock";
import { Batch } from "@/models/batch";
import { Product } from "@/models/product";

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

/**
 * Returns the active RETAIL StockLocation if configured, or null if multi-location
 * has not yet been initialized.
 */
export async function getRetailLocation(
  session?: mongoose.ClientSession
): Promise<IStockLocationDocument | null> {
  await connectDB();
  const query = StockLocation.findOne({ type: "RETAIL", status: "ACTIVE" });
  if (session) query.session(session);
  return query;
}

/**
 * Idempotently provisions and returns the single system-managed RETAIL StockLocation
 * using the configured Business Profile (shopName) from Settings.
 * - Reuses existing active RETAIL location without modifying its stock or identity.
 * - Throws an explicit error if Business Profile / shopName is missing (never invents a name).
 * - Concurrency-safe via the database unique partial index on { type: "RETAIL" }.
 */
export async function ensureRetailLocation(
  session?: mongoose.ClientSession
): Promise<IStockLocationDocument> {
  await connectDB();

  const existingActive = await StockLocation.findOne({
    type: "RETAIL",
    status: "ACTIVE",
  }).session(session || null);
  if (existingActive) {
    return existingActive;
  }

  const existingAny = await StockLocation.findOne({ type: "RETAIL" }).session(session || null);
  if (existingAny) {
    existingAny.status = "ACTIVE";
    await existingAny.save(session ? { session } : undefined);
    return existingAny;
  }

  const settingsDoc =
    (await Settings.findOne({ settingsKey: "GLOBAL_SETTINGS" })
      .session(session || null)
      .lean()) ||
    (await Settings.findOne({ "businessProfile.shopName": { $exists: true, $ne: "" } })
      .session(session || null)
      .lean());
  const shopName = settingsDoc?.businessProfile?.shopName?.trim();
  if (!settingsDoc || !shopName) {
    throw new Error(
      "Business Profile is not configured. Please complete Business Profile settings (Shop Name) before using Inventory (Shop)."
    );
  }

  const addr = settingsDoc.businessProfile?.address;
  const formattedAddress = addr
    ? [addr.street, addr.villageTown, addr.district, addr.state, addr.pincode]
        .filter(Boolean)
        .join(", ")
    : undefined;

  // Choose an unused code following existing conventions
  let code = "RETAIL";
  const codeTaken = await StockLocation.findOne({ code }).session(session || null).lean();
  if (codeTaken) {
    code = "RETAIL-SHOP";
    const altTaken = await StockLocation.findOne({ code }).session(session || null).lean();
    if (altTaken) {
      code = `RETAIL-${Date.now().toString(36).toUpperCase().slice(-4)}`;
    }
  }

  try {
    const [created] = await StockLocation.create(
      [
        {
          name: shopName,
          code,
          type: "RETAIL",
          address: formattedAddress || undefined,
          contactPerson: settingsDoc.businessProfile?.proprietorName?.trim() || undefined,
          contactNumber: settingsDoc.businessProfile?.phone?.trim() || undefined,
          notes: "System-managed Shop Inventory location",
          status: "ACTIVE",
        },
      ],
      session ? { session } : {}
    );
    return created;
  } catch (err: any) {
    // Handle concurrent provisioning race on unique partial index { type: "RETAIL" }
    if (err?.code === 11000) {
      const winner = await StockLocation.findOne({ type: "RETAIL" }).session(session || null);
      if (winner) {
        if (winner.status !== "ACTIVE") {
          winner.status = "ACTIVE";
          await winner.save(session ? { session } : undefined);
        }
        return winner;
      }
    }
    throw err;
  }
}

/**
 * Checks whether at least one StockLocation exists in the database.
 */
export async function isMultiLocationConfigured(
  session?: mongoose.ClientSession
): Promise<boolean> {
  await connectDB();
  const query = StockLocation.countDocuments({});
  if (session) query.session(session);
  const count = await query;
  return count > 0;
}

/**
 * Authoritative location-aware stock adjustment.
 * Atomically updates WarehouseStock (available quantity and/or inTransitQuantity)
 * with concurrency-safe conditional guards, then derives Batch.quantity and
 * Product.currentStock from all location available balances (excluding in-transit).
 */
export async function adjustLocationStock(params: {
  locationId: string | mongoose.Types.ObjectId;
  productId: string | mongoose.Types.ObjectId;
  batchId: string | mongoose.Types.ObjectId;
  deltaAvailable?: number;
  deltaInTransit?: number;
  unit: string;
  session: mongoose.ClientSession;
}) {
  const {
    locationId,
    productId,
    batchId,
    deltaAvailable = 0,
    deltaInTransit = 0,
    unit,
    session,
  } = params;

  await connectDB();

  const locObjId = new mongoose.Types.ObjectId(locationId);
  const prodObjId = new mongoose.Types.ObjectId(productId);
  const batchObjId = new mongoose.Types.ObjectId(batchId);

  const dAvail = round2(deltaAvailable);
  const dTransit = round2(deltaInTransit);

  if (!Number.isFinite(dAvail) || !Number.isFinite(dTransit)) {
    throw new Error("Stock adjustment quantity must be a finite number.");
  }

  if (dAvail === 0 && dTransit === 0) {
    return null;
  }

  // Capture pre-update allocated totals sequentially (MongoDB sessions do not support parallel ops)
  const prevBatchAgg = await WarehouseStock.aggregate([
    { $match: { batchId: batchObjId } },
    { $group: { _id: "$batchId", totalQty: { $sum: "$quantity" } } },
  ]).session(session);
  const prevProdAgg = await WarehouseStock.aggregate([
    { $match: { productId: prodObjId } },
    { $group: { _id: "$productId", totalQty: { $sum: "$quantity" } } },
  ]).session(session);
  const batchBefore = await Batch.findById(batchObjId).session(session);
  const productBefore = await Product.findById(prodObjId).select("currentStock").session(session);

  const prevBatchAllocated = round2(prevBatchAgg[0]?.totalQty || 0);
  const prevProdAllocated = round2(prevProdAgg[0]?.totalQty || 0);
  const unallocatedLegacyBatch = Math.max(
    0,
    round2((batchBefore?.quantity || 0) - prevBatchAllocated)
  );
  const unallocatedLegacyProduct = Math.max(
    0,
    round2((productBefore?.currentStock || 0) - prevProdAllocated)
  );

  let stockDoc;

  if (dAvail >= 0 && dTransit >= 0) {
    // Concurrency-safe atomic upsert for additions/initial balances
    stockDoc = await WarehouseStock.findOneAndUpdate(
      { locationId: locObjId, batchId: batchObjId },
      {
        $inc: {
          quantity: dAvail,
          inTransitQuantity: dTransit,
        },
        $setOnInsert: {
          locationId: locObjId,
          productId: prodObjId,
          batchId: batchObjId,
          unit: unit.toUpperCase().trim(),
        },
      },
      { upsert: true, new: true, session }
    );
  } else {
    // Precision-safe conditional deduction guard (0.0001 tolerance for IEEE-754 drift)
    const filter: Record<string, unknown> = {
      locationId: locObjId,
      batchId: batchObjId,
    };
    if (dAvail < 0) {
      filter.quantity = { $gte: round2(Math.abs(dAvail) - 0.0001) };
    }
    if (dTransit < 0) {
      filter.inTransitQuantity = { $gte: round2(Math.abs(dTransit) - 0.0001) };
    }

    const updated = await WarehouseStock.findOneAndUpdate(
      filter,
      {
        $inc: {
          quantity: dAvail,
          inTransitQuantity: dTransit,
        },
      },
      { new: true, session }
    );

    if (!updated) {
      throw new Error(
        dAvail < 0
          ? "Insufficient available stock at selected location for this batch."
          : "Insufficient in-transit stock at selected location for this batch."
      );
    }
    stockDoc = updated;
  }

  const roundedQty = round2(Math.max(0, stockDoc.quantity));
  const roundedTransit = round2(Math.max(0, stockDoc.inTransitQuantity));
  if (stockDoc.quantity !== roundedQty || stockDoc.inTransitQuantity !== roundedTransit) {
    stockDoc.quantity = roundedQty;
    stockDoc.inTransitQuantity = roundedTransit;
    await stockDoc.save({ session });
  }

  // Derive Batch.quantity from all location available balances + preserved unallocated legacy balance
  const batchAgg = await WarehouseStock.aggregate([
    { $match: { batchId: batchObjId } },
    {
      $group: {
        _id: "$batchId",
        totalQty: { $sum: "$quantity" },
        totalTransit: { $sum: "$inTransitQuantity" },
      },
    },
  ]).session(session);

  const totalBatchAvailable = round2(batchAgg[0]?.totalQty || 0);
  const totalBatchInTransit = round2(batchAgg[0]?.totalTransit || 0);
  const effectiveBatchQty = round2(totalBatchAvailable + unallocatedLegacyBatch);

  if (batchBefore) {
    batchBefore.quantity = effectiveBatchQty;
    const isExpired = isBatchExpired(batchBefore.expiryDate, batchBefore.status);

    if (isExpired) {
      batchBefore.status = "EXPIRED";
    } else if (effectiveBatchQty > 0 || totalBatchInTransit > 0) {
      batchBefore.status = "ACTIVE";
    } else {
      batchBefore.status = "DEPLETED";
    }
    await batchBefore.save({ session });
  }

  // Derive Product.currentStock from all location available balances + preserved unallocated legacy balance
  const prodAgg = await WarehouseStock.aggregate([
    { $match: { productId: prodObjId } },
    { $group: { _id: "$productId", totalQty: { $sum: "$quantity" } } },
  ]).session(session);

  const totalProductAvailable = round2(prodAgg[0]?.totalQty || 0);
  const effectiveProductStock = round2(totalProductAvailable + unallocatedLegacyProduct);
  await Product.findByIdAndUpdate(
    prodObjId,
    { $set: { currentStock: effectiveProductStock } },
    { session }
  );

  return stockDoc;
}

/**
 * Returns RETAIL location available (non-expired) stock totals per product and per batch.
 */
export async function getRetailStockSnapshot(
  retailLocationId: string | mongoose.Types.ObjectId,
  productIds?: string[],
  session?: mongoose.ClientSession
): Promise<{
  productQtyMap: Map<string, number>;
  batchQtyMap: Map<string, number>;
}> {
  await connectDB();
  const match: Record<string, unknown> = {
    locationId: new mongoose.Types.ObjectId(retailLocationId),
  };
  if (productIds && productIds.length > 0) {
    match.productId = {
      $in: productIds
        .filter((id) => mongoose.Types.ObjectId.isValid(id))
        .map((id) => new mongoose.Types.ObjectId(id)),
    };
  }

  const wsQuery = WarehouseStock.find(match).lean();
  if (session) wsQuery.session(session);
  const rows = await wsQuery;

  const batchIds = rows.map((r) => r.batchId);
  const batchQuery = Batch.find({ _id: { $in: batchIds } })
    .select("_id status expiryDate")
    .lean();
  if (session) batchQuery.session(session);
  const batches = batchIds.length > 0 ? await batchQuery : [];

  const expiredBatchIds = new Set<string>();
  for (const b of batches) {
    if (isBatchExpired(b.expiryDate, b.status)) {
      expiredBatchIds.add(b._id.toString());
    }
  }

  const productQtyMap = new Map<string, number>();
  const batchQtyMap = new Map<string, number>();

  for (const r of rows) {
    const bid = r.batchId.toString();
    if (expiredBatchIds.has(bid)) continue;
    const pid = r.productId.toString();
    const qty = round2(r.quantity || 0);
    productQtyMap.set(pid, round2((productQtyMap.get(pid) || 0) + qty));
    batchQtyMap.set(bid, round2((batchQtyMap.get(bid) || 0) + qty));
  }

  return { productQtyMap, batchQtyMap };
}

