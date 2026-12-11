import mongoose, { Document, Model, Schema } from "mongoose";
import type {
  StockLocationType,
  StockTransferStatus,
  TransferDiscrepancyType,
} from "@/types/warehouse";

export interface IStockTransferItemDocument {
  productId: mongoose.Types.ObjectId;
  productSnapshot: {
    name: string;
    sku: string;
    primaryUnit: string;
  };
  batchId: mongoose.Types.ObjectId;
  batchNumber: string;
  unit: string;
  unitCost: number;
  expiryDate?: Date;
  requestedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  discrepancyQty: number;
  discrepancyType: TransferDiscrepancyType;
  discrepancyResolved: boolean;
  discrepancyNotes?: string;
}

export interface IStockTransferDocument extends Document {
  transferNumber: string;
  sourceLocationId: mongoose.Types.ObjectId;
  sourceLocationSnapshot: {
    name: string;
    code: string;
    type: StockLocationType;
  };
  destinationLocationId: mongoose.Types.ObjectId;
  destinationLocationSnapshot: {
    name: string;
    code: string;
    type: StockLocationType;
  };
  transferDate: Date;
  status: StockTransferStatus;
  items: IStockTransferItemDocument[];
  notes?: string;
  createdById: mongoose.Types.ObjectId;
  createdByName: string;
  approvedById?: mongoose.Types.ObjectId;
  approvedByName?: string;
  approvedAt?: Date;
  dispatchedById?: mongoose.Types.ObjectId;
  dispatchedByName?: string;
  dispatchedAt?: Date;
  receivedById?: mongoose.Types.ObjectId;
  receivedByName?: string;
  receivedAt?: Date;
  cancelledById?: mongoose.Types.ObjectId;
  cancelledByName?: string;
  cancelledAt?: Date;
  cancelReason?: string;
  dispatchIdempotencyKey?: string;
  receiptIdempotencyKeys: string[];
  auditHistory: Array<{
    action: string;
    actorId: string;
    actorName: string;
    timestamp: Date;
    notes?: string;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const StockTransferItemSchema = new Schema<IStockTransferItemDocument>(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    productSnapshot: {
      name: { type: String, required: true },
      sku: { type: String, required: true },
      primaryUnit: { type: String, required: true },
    },
    batchId: { type: Schema.Types.ObjectId, ref: "Batch", required: true },
    batchNumber: { type: String, required: true, trim: true, uppercase: true },
    unit: { type: String, required: true, trim: true, uppercase: true },
    unitCost: { type: Number, required: true, min: 0, default: 0 },
    expiryDate: { type: Date },
    requestedQty: { type: Number, required: true, min: 0.0001 },
    dispatchedQty: { type: Number, required: true, min: 0, default: 0 },
    receivedQty: { type: Number, required: true, min: 0, default: 0 },
    discrepancyQty: { type: Number, required: true, default: 0 },
    discrepancyType: {
      type: String,
      enum: ["NONE", "SHORTAGE", "EXCESS", "DAMAGED"],
      default: "NONE",
    },
    discrepancyResolved: { type: Boolean, default: true },
    discrepancyNotes: { type: String, trim: true },
  },
  { _id: false }
);

const StockTransferSchema = new Schema<IStockTransferDocument>(
  {
    transferNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    sourceLocationId: {
      type: Schema.Types.ObjectId,
      ref: "StockLocation",
      required: true,
      index: true,
    },
    sourceLocationSnapshot: {
      name: { type: String, required: true },
      code: { type: String, required: true },
      type: { type: String, enum: ["RETAIL", "WAREHOUSE"], required: true },
    },
    destinationLocationId: {
      type: Schema.Types.ObjectId,
      ref: "StockLocation",
      required: true,
      index: true,
    },
    destinationLocationSnapshot: {
      name: { type: String, required: true },
      code: { type: String, required: true },
      type: { type: String, enum: ["RETAIL", "WAREHOUSE"], required: true },
    },
    transferDate: { type: Date, required: true, default: Date.now, index: true },
    status: {
      type: String,
      enum: [
        "DRAFT",
        "APPROVED",
        "DISPATCHED",
        "PARTIALLY_RECEIVED",
        "RECEIVED",
        "CANCELLED",
      ],
      default: "DRAFT",
      index: true,
    },
    items: { type: [StockTransferItemSchema], required: true },
    notes: { type: String, trim: true, maxlength: 500 },
    createdById: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: { type: String, required: true, trim: true },
    approvedById: { type: Schema.Types.ObjectId, ref: "User" },
    approvedByName: { type: String, trim: true },
    approvedAt: { type: Date },
    dispatchedById: { type: Schema.Types.ObjectId, ref: "User" },
    dispatchedByName: { type: String, trim: true },
    dispatchedAt: { type: Date },
    receivedById: { type: Schema.Types.ObjectId, ref: "User" },
    receivedByName: { type: String, trim: true },
    receivedAt: { type: Date },
    cancelledById: { type: Schema.Types.ObjectId, ref: "User" },
    cancelledByName: { type: String, trim: true },
    cancelledAt: { type: Date },
    cancelReason: { type: String, trim: true },
    dispatchIdempotencyKey: { type: String, trim: true, sparse: true },
    receiptIdempotencyKeys: { type: [String], default: [] },
    auditHistory: {
      type: [
        {
          action: { type: String, required: true },
          actorId: { type: String, required: true },
          actorName: { type: String, required: true },
          timestamp: { type: Date, default: Date.now },
          notes: { type: String },
        },
      ],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_, ret: any) => {
        ret.id = ret._id.toString();
        ret.sourceLocationId = ret.sourceLocationId?.toString();
        ret.destinationLocationId = ret.destinationLocationId?.toString();
        ret.createdById = ret.createdById?.toString();
        if (ret.approvedById) ret.approvedById = ret.approvedById.toString();
        if (ret.dispatchedById) ret.dispatchedById = ret.dispatchedById.toString();
        if (ret.receivedById) ret.receivedById = ret.receivedById.toString();
        if (ret.cancelledById) ret.cancelledById = ret.cancelledById.toString();
        if (ret.items) {
          ret.items = ret.items.map((it: any) => ({
            ...it,
            productId: it.productId?.toString(),
            batchId: it.batchId?.toString(),
          }));
        }
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const StockTransfer: Model<IStockTransferDocument> =
  mongoose.models.StockTransfer ||
  mongoose.model<IStockTransferDocument>("StockTransfer", StockTransferSchema);

