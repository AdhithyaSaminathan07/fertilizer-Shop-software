import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { getNextFormattedNumber, getYearMonthPrefix } from "@/lib/counter";
import { logAuditEvent } from "@/lib/auth";
import { getKolkataTodayYmd } from "@/lib/date-periods";
import { RentalEquipment } from "@/models/rental-equipment";
import { EquipmentRental } from "@/models/equipment-rental";
import { Sale } from "@/models/sale";
import type { IEquipmentRental, IRentalEquipment, IRentalItem } from "@/types/rental";

export interface RentalActorContext {
  id: string;
  name: string;
  ip?: string;
}

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function toKolkataUtcMidnightMs(dateInput: Date | string): number {
  const ymd = getKolkataTodayYmd(new Date(dateInput));
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * Rental Days = max(1, calendar day difference between returnDate and issueDate in Asia/Kolkata).
 */
export function calculateRentalDays(issueDate: Date | string, returnDate: Date | string): number {
  const issueMs = toKolkataUtcMidnightMs(issueDate);
  const returnMs = toKolkataUtcMidnightMs(returnDate);
  if (returnMs < issueMs) {
    throw new Error("Return date cannot be earlier than the issue date.");
  }
  const diffDays = Math.round((returnMs - issueMs) / 86400000);
  return Math.max(1, diffDays);
}

async function generateRentalNumber(): Promise<string> {
  const prefix = getYearMonthPrefix("RNT");
  return getNextFormattedNumber({
    prefix,
    padLength: 4,
    findMaxExistingSeq: async () => {
      const last = await EquipmentRental.findOne({ rentalNumber: { $regex: `^${prefix}` } })
        .sort({ rentalNumber: -1 })
        .select("rentalNumber")
        .lean();
      if (!last?.rentalNumber) return 0;
      const parts = last.rentalNumber.split("-");
      const seq = parseInt(parts[2], 10);
      return Number.isNaN(seq) ? 0 : seq;
    },
  });
}

export async function listRentalEquipment(filters?: {
  status?: "ACTIVE" | "INACTIVE" | "ALL";
  onlyAvailable?: boolean;
}): Promise<IRentalEquipment[]> {
  await connectDB();
  const query: Record<string, unknown> = {};
  if (filters?.status && filters.status !== "ALL") {
    query.status = filters.status;
  }
  if (filters?.onlyAvailable) {
    query.status = "ACTIVE";
    query.availability = "AVAILABLE";
  }
  const docs = await RentalEquipment.find(query).sort({ name: 1, createdAt: -1 }).lean();
  return docs.map((d: any) => ({
    ...d,
    id: d._id.toString(),
    _id: d._id.toString(),
  }));
}

export async function createRentalEquipment(
  input: {
    name: string;
    code?: string;
    dailyRate: number;
    status?: "ACTIVE" | "INACTIVE";
    notes?: string;
  },
  actor: RentalActorContext
): Promise<IRentalEquipment> {
  await connectDB();

  const [created] = await RentalEquipment.create([
    {
      name: input.name.trim(),
      code: input.code?.trim() ? input.code.trim().toUpperCase() : undefined,
      dailyRate: round2(input.dailyRate),
      status: input.status || "ACTIVE",
      availability: "AVAILABLE",
      notes: input.notes?.trim() || undefined,
    },
  ]);

  await logAuditEvent({
    action: "RENTAL_EQUIPMENT_CREATED" as any,
    userId: actor.id,
    userName: actor.name,
    ipAddress: actor.ip,
    details: {
      equipmentId: created._id.toString(),
      name: created.name,
      code: created.code,
      dailyRate: created.dailyRate,
    },
  });

  return created.toJSON() as unknown as IRentalEquipment;
}

export async function updateRentalEquipment(
  id: string,
  input: {
    name?: string;
    code?: string;
    dailyRate?: number;
    status?: "ACTIVE" | "INACTIVE";
    notes?: string;
  },
  actor: RentalActorContext
): Promise<IRentalEquipment> {
  await connectDB();
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new Error("Invalid equipment ID");
  }

  const session = await mongoose.startSession();
  let updatedJson: IRentalEquipment | null = null;

  try {
    await session.withTransaction(async () => {
      const equip = await RentalEquipment.findById(id).session(session);
      if (!equip) {
        throw new Error("Rental equipment not found");
      }

      if (equip.availability === "RENTED" && input.status === "INACTIVE") {
        throw new Error(
          `Cannot deactivate '${equip.name}' while it is currently rented out.`
        );
      }

      if (input.name !== undefined) equip.name = input.name.trim();
      if (input.code !== undefined) {
        equip.code = input.code.trim() ? input.code.trim().toUpperCase() : undefined;
      }
      if (input.dailyRate !== undefined) equip.dailyRate = round2(input.dailyRate);
      if (input.notes !== undefined) equip.notes = input.notes.trim() || undefined;

      if (input.status !== undefined) {
        equip.status = input.status;
        // Manually activating damaged equipment makes it available again
        if (input.status === "ACTIVE" && equip.availability === "DAMAGED") {
          equip.availability = "AVAILABLE";
        }
      }

      await equip.save({ session });

      await logAuditEvent({
        action: "RENTAL_EQUIPMENT_UPDATED" as any,
        userId: actor.id,
        userName: actor.name,
        ipAddress: actor.ip,
        details: {
          equipmentId: equip._id.toString(),
          name: equip.name,
          status: equip.status,
          availability: equip.availability,
          dailyRate: equip.dailyRate,
        },
        session,
      });

      updatedJson = equip.toJSON() as unknown as IRentalEquipment;
    });
  } finally {
    await session.endSession();
  }

  return updatedJson!;
}

function normalizeRental(doc: any): IEquipmentRental {
  const id = doc._id ? doc._id.toString() : doc.id;
  const rawItems: any[] = Array.isArray(doc.items) && doc.items.length > 0 ? doc.items : [];

  let items: IRentalItem[];
  if (rawItems.length > 0) {
    items = rawItems.map((item) => ({
      equipmentId: item.equipmentId?.toString(),
      equipmentSnapshot: {
        name: item.equipmentSnapshot?.name || "Equipment",
        code: item.equipmentSnapshot?.code || undefined,
      },
      dailyRate: Number(item.dailyRate ?? 0),
      returnDate: item.returnDate ? new Date(item.returnDate).toISOString() : undefined,
      returnCondition: item.returnCondition || undefined,
      rentalDays: item.rentalDays ?? undefined,
      rentalAmount: item.rentalAmount ?? undefined,
    }));
  } else {
    items = [
      {
        equipmentId: doc.equipmentId ? doc.equipmentId.toString() : "",
        equipmentSnapshot: {
          name: doc.equipmentSnapshot?.name || "Equipment",
          code: doc.equipmentSnapshot?.code || undefined,
        },
        dailyRate: Number(doc.dailyRate ?? 0),
        returnDate: doc.returnDate ? new Date(doc.returnDate).toISOString() : undefined,
        returnCondition: doc.returnCondition || undefined,
        rentalDays: doc.rentalDays ?? undefined,
        rentalAmount: doc.totalAmount ?? undefined,
      },
    ];
  }

  const combinedDailyRate = round2(
    items.reduce((sum, it) => sum + Number(it.dailyRate || 0), 0)
  );

  return {
    ...doc,
    id,
    _id: id,
    equipmentId: doc.equipmentId ? doc.equipmentId.toString() : items[0]?.equipmentId,
    equipmentSnapshot: doc.equipmentSnapshot || items[0]?.equipmentSnapshot,
    dailyRate: Number(doc.dailyRate ?? combinedDailyRate),
    items,
  };
}

function attachInvoiceSummary(
  rental: IEquipmentRental,
  saleDoc: any
): IEquipmentRental {
  if (!saleDoc) return rental;
  const totalAmount = round2(Number(saleDoc.grandTotal ?? 0));
  const totalPaid = round2(
    Number(saleDoc.payment?.totalPaid ?? 0) + Number(saleDoc.repaidAmount ?? 0)
  );
  const outstanding = round2(
    saleDoc.outstandingAmount !== undefined
      ? Number(saleDoc.outstandingAmount)
      : Math.max(0, totalAmount - totalPaid)
  );

  return {
    ...rental,
    invoiceId: saleDoc._id?.toString() || rental.invoiceId,
    invoiceNumber: saleDoc.invoiceNumber || rental.invoiceNumber,
    invoiceStatus: saleDoc.status,
    invoiceTotalAmount: totalAmount,
    invoiceTotalPaid: totalPaid,
    invoiceOutstanding: saleDoc.status === "CANCELLED" ? 0 : outstanding,
  };
}

export async function listEquipmentRentals(filters?: {
  status?: "ACTIVE" | "RETURNED" | "ALL";
}): Promise<IEquipmentRental[]> {
  await connectDB();
  const query: Record<string, unknown> = {};
  if (filters?.status && filters.status !== "ALL") {
    query.status = filters.status;
  }
  const docs = await EquipmentRental.find(query).sort({ issueDate: -1, createdAt: -1 }).lean();
  const normalized = docs.map((d: any) => normalizeRental(d));

  const invoiceIds = normalized
    .map((r) => r.invoiceId)
    .filter((id): id is string => Boolean(id && mongoose.Types.ObjectId.isValid(id)));

  if (invoiceIds.length === 0) return normalized;

  const sales = await Sale.find({ _id: { $in: invoiceIds } })
    .select("invoiceNumber status grandTotal payment.totalPaid repaidAmount outstandingAmount")
    .lean();
  const saleMap = new Map<string, any>();
  for (const s of sales) {
    saleMap.set(s._id.toString(), s);
  }

  return normalized.map((r) =>
    r.invoiceId && saleMap.has(r.invoiceId)
      ? attachInvoiceSummary(r, saleMap.get(r.invoiceId))
      : r
  );
}

export async function getEquipmentRentalById(id: string): Promise<IEquipmentRental | null> {
  await connectDB();
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const doc = await EquipmentRental.findById(id).lean();
  if (!doc) return null;
  const rental = normalizeRental(doc);
  if (rental.invoiceId && mongoose.Types.ObjectId.isValid(rental.invoiceId)) {
    const saleDoc = await Sale.findById(rental.invoiceId)
      .select("invoiceNumber status grandTotal payment.totalPaid repaidAmount outstandingAmount")
      .lean();
    if (saleDoc) return attachInvoiceSummary(rental, saleDoc);
  }
  return rental;
}

export async function issueEquipmentRental(
  input: {
    customerName: string;
    customerPhone?: string;
    issueDate?: string;
    items?: { equipmentId: string; dailyRate: number }[];
    equipmentId?: string;
    dailyRate?: number;
    agreementAccepted: boolean;
  },
  actor: RentalActorContext
): Promise<IEquipmentRental> {
  await connectDB();
  if (!input.agreementAccepted) {
    throw new Error("Customer must accept the rental agreement before issuing.");
  }

  const requestedItems =
    Array.isArray(input.items) && input.items.length > 0
      ? input.items
      : input.equipmentId && input.dailyRate !== undefined
        ? [{ equipmentId: input.equipmentId, dailyRate: input.dailyRate }]
        : [];

  if (requestedItems.length === 0) {
    throw new Error("At least one equipment item is required.");
  }

  const seenIds = new Set<string>();
  for (const item of requestedItems) {
    if (!mongoose.Types.ObjectId.isValid(item.equipmentId)) {
      throw new Error("Invalid equipment ID");
    }
    if (seenIds.has(item.equipmentId)) {
      throw new Error("Duplicate equipment cannot be selected in the same rental.");
    }
    seenIds.add(item.equipmentId);
  }

  const issueDateObj = input.issueDate ? new Date(input.issueDate) : new Date();
  if (Number.isNaN(issueDateObj.getTime())) {
    throw new Error("Invalid issue date");
  }

  const rentalNumber = await generateRentalNumber();
  const session = await mongoose.startSession();
  let createdJson: IEquipmentRental | null = null;

  try {
    await session.withTransaction(async () => {
      const claimedItems: {
        equipmentId: mongoose.Types.ObjectId;
        equipmentSnapshot: { name: string; code?: string };
        dailyRate: number;
      }[] = [];

      for (const reqItem of requestedItems) {
        const equip = await RentalEquipment.findOneAndUpdate(
          {
            _id: reqItem.equipmentId,
            status: "ACTIVE",
            availability: "AVAILABLE",
          },
          { $set: { availability: "RENTED" } },
          { session, returnDocument: "after" }
        );

        if (!equip) {
          const existing = await RentalEquipment.findById(reqItem.equipmentId)
            .session(session)
            .lean();
          if (!existing) throw new Error("Selected rental equipment not found.");
          if (existing.availability === "RENTED") {
            throw new Error(`'${existing.name}' is already rented out.`);
          }
          if (existing.availability === "DAMAGED") {
            throw new Error(
              `'${existing.name}' is marked Damaged and must be re-activated in Settings before renting.`
            );
          }
          throw new Error(`'${existing.name}' is currently inactive and cannot be rented.`);
        }

        claimedItems.push({
          equipmentId: equip._id,
          equipmentSnapshot: {
            name: equip.name,
            code: equip.code,
          },
          dailyRate: round2(reqItem.dailyRate),
        });
      }

      const combinedDailyRate = round2(
        claimedItems.reduce((sum, item) => sum + item.dailyRate, 0)
      );

      const [rental] = await EquipmentRental.create(
        [
          {
            rentalNumber,
            items: claimedItems,
            equipmentId: claimedItems[0].equipmentId,
            equipmentSnapshot: claimedItems[0].equipmentSnapshot,
            customerName: input.customerName.trim(),
            customerPhone: input.customerPhone?.trim() || undefined,
            issueDate: issueDateObj,
            dailyRate: combinedDailyRate,
            agreementAccepted: true,
            status: "ACTIVE",
            amountReceived: 0,
            balanceDue: 0,
            issuedById: new mongoose.Types.ObjectId(actor.id),
            issuedByName: actor.name,
          },
        ],
        { session }
      );

      await logAuditEvent({
        action: "RENTAL_ISSUED" as any,
        userId: actor.id,
        userName: actor.name,
        ipAddress: actor.ip,
        details: {
          rentalId: rental._id.toString(),
          rentalNumber,
          itemCount: claimedItems.length,
          equipmentNames: claimedItems.map((i) => i.equipmentSnapshot.name),
          customerName: rental.customerName,
          combinedDailyRate,
        },
        session,
      });

      createdJson = normalizeRental(rental.toJSON());
    });
  } finally {
    await session.endSession();
  }

  return createdJson!;
}

export async function returnEquipmentRental(
  id: string,
  input: {
    items?: {
      equipmentId: string;
      returnDate?: string;
      returnCondition: "GOOD" | "DAMAGED";
    }[];
    returnDate?: string;
    returnCondition?: "GOOD" | "DAMAGED";
    amountReceived: number;
    notes?: string;
  },
  actor: RentalActorContext
): Promise<IEquipmentRental> {
  await connectDB();
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new Error("Invalid rental ID");
  }

  const defaultReturnDateObj = input.returnDate ? new Date(input.returnDate) : new Date();
  if (Number.isNaN(defaultReturnDateObj.getTime())) {
    throw new Error("Invalid return date");
  }

  const session = await mongoose.startSession();
  let updatedJson: IEquipmentRental | null = null;

  try {
    await session.withTransaction(async () => {
      const existing = await EquipmentRental.findById(id).session(session);
      if (!existing) {
        throw new Error("Rental record not found");
      }
      if (existing.status !== "ACTIVE") {
        throw new Error(`Rental '${existing.rentalNumber}' has already been returned.`);
      }

      const normalizedExisting = normalizeRental(existing.toObject());
      const existingItems = normalizedExisting.items;

      const returnMap = new Map<
        string,
        { returnDate?: string; returnCondition: "GOOD" | "DAMAGED" }
      >();
      if (Array.isArray(input.items) && input.items.length > 0) {
        for (const ri of input.items) {
          returnMap.set(ri.equipmentId, {
            returnDate: ri.returnDate,
            returnCondition: ri.returnCondition,
          });
        }
      }

      const updatedItems: {
        equipmentId: mongoose.Types.ObjectId;
        equipmentSnapshot: { name: string; code?: string };
        dailyRate: number;
        returnDate: Date;
        returnCondition: "GOOD" | "DAMAGED";
        rentalDays: number;
        rentalAmount: number;
      }[] = [];

      for (const item of existingItems) {
        const override = returnMap.get(item.equipmentId);
        const condition = override?.returnCondition || input.returnCondition;
        if (!condition) {
          throw new Error(
            `Return condition is required for '${item.equipmentSnapshot.name}'.`
          );
        }
        const itemReturnDateObj = override?.returnDate
          ? new Date(override.returnDate)
          : defaultReturnDateObj;
        if (Number.isNaN(itemReturnDateObj.getTime())) {
          throw new Error(
            `Invalid return date for '${item.equipmentSnapshot.name}'.`
          );
        }

        const rentalDays = calculateRentalDays(existing.issueDate, itemReturnDateObj);
        const rentalAmount = round2(rentalDays * item.dailyRate);

        updatedItems.push({
          equipmentId: new mongoose.Types.ObjectId(item.equipmentId),
          equipmentSnapshot: item.equipmentSnapshot,
          dailyRate: item.dailyRate,
          returnDate: itemReturnDateObj,
          returnCondition: condition,
          rentalDays,
          rentalAmount,
        });
      }

      const totalAmount = round2(
        updatedItems.reduce((sum, it) => sum + it.rentalAmount, 0)
      );
      const amountReceived = round2(input.amountReceived || 0);

      if (amountReceived < 0) {
        throw new Error("Amount received cannot be negative.");
      }
      if (amountReceived > totalAmount + 0.001) {
        throw new Error(
          `Amount received (₹${amountReceived.toFixed(2)}) cannot exceed total rental amount (₹${totalAmount.toFixed(2)}).`
        );
      }

      const balanceDue = Math.max(0, round2(totalAmount - amountReceived));
      const now = new Date();
      const latestReturnDate = new Date(
        Math.max(...updatedItems.map((it) => it.returnDate.getTime()))
      );
      const maxRentalDays = Math.max(...updatedItems.map((it) => it.rentalDays));
      const overallCondition: "GOOD" | "DAMAGED" = updatedItems.some(
        (it) => it.returnCondition === "DAMAGED"
      )
        ? "DAMAGED"
        : "GOOD";

      const updatedRental = await EquipmentRental.findOneAndUpdate(
        { _id: id, status: "ACTIVE" },
        {
          $set: {
            status: "RETURNED",
            items: updatedItems,
            returnDate: latestReturnDate,
            returnCondition: overallCondition,
            rentalDays: maxRentalDays,
            totalAmount,
            amountReceived,
            balanceDue,
            notes: input.notes?.trim() || undefined,
            returnedById: new mongoose.Types.ObjectId(actor.id),
            returnedByName: actor.name,
            returnedAt: now,
          },
        },
        { session, returnDocument: "after" }
      );

      if (!updatedRental) {
        throw new Error(`Rental '${existing.rentalNumber}' was already returned concurrently.`);
      }

      for (const item of updatedItems) {
        const equipUpdate =
          item.returnCondition === "GOOD"
            ? { availability: "AVAILABLE" }
            : { availability: "DAMAGED", status: "INACTIVE" };

        await RentalEquipment.findByIdAndUpdate(
          item.equipmentId,
          { $set: equipUpdate },
          { session }
        );
      }

      await logAuditEvent({
        action: "RENTAL_RETURNED" as any,
        userId: actor.id,
        userName: actor.name,
        ipAddress: actor.ip,
        details: {
          rentalId: updatedRental._id.toString(),
          rentalNumber: updatedRental.rentalNumber,
          overallCondition,
          itemConditions: updatedItems.map((i) => ({
            name: i.equipmentSnapshot.name,
            condition: i.returnCondition,
            days: i.rentalDays,
            amount: i.rentalAmount,
          })),
          totalAmount,
          amountReceived,
          balanceDue,
        },
        session,
      });

      updatedJson = normalizeRental(updatedRental.toJSON());
    });
  } finally {
    await session.endSession();
  }

  return updatedJson!;
}

