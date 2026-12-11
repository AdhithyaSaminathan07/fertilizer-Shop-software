import mongoose, { Schema, Document, Model } from "mongoose";
import type { EquipmentRentalStatus, EquipmentReturnCondition } from "@/types/rental";

export interface IRentalItemSubdoc {
  equipmentId: mongoose.Types.ObjectId;
  equipmentSnapshot: {
    name: string;
    code?: string;
  };
  dailyRate: number;
  returnDate?: Date;
  returnCondition?: EquipmentReturnCondition;
  rentalDays?: number;
  rentalAmount?: number;
}

export interface IEquipmentRentalDocument extends Document {
  rentalNumber: string;
  items: IRentalItemSubdoc[];
  equipmentId?: mongoose.Types.ObjectId;
  equipmentSnapshot?: {
    name: string;
    code?: string;
  };
  customerName: string;
  customerPhone?: string;
  issueDate: Date;
  dailyRate: number;
  agreementAccepted: boolean;
  status: EquipmentRentalStatus;
  returnDate?: Date;
  returnCondition?: EquipmentReturnCondition;
  rentalDays?: number;
  totalAmount?: number;
  amountReceived: number;
  balanceDue: number;
  invoiceId?: mongoose.Types.ObjectId;
  invoiceNumber?: string;
  notes?: string;
  issuedById?: mongoose.Types.ObjectId;
  issuedByName?: string;
  returnedById?: mongoose.Types.ObjectId;
  returnedByName?: string;
  returnedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const RentalItemSchema = new Schema<IRentalItemSubdoc>(
  {
    equipmentId: {
      type: Schema.Types.ObjectId,
      ref: "RentalEquipment",
      required: true,
    },
    equipmentSnapshot: {
      name: { type: String, required: true, trim: true },
      code: { type: String, trim: true },
    },
    dailyRate: { type: Number, required: true, min: 0 },
    returnDate: { type: Date },
    returnCondition: { type: String, enum: ["GOOD", "DAMAGED"] },
    rentalDays: { type: Number, min: 1 },
    rentalAmount: { type: Number, min: 0 },
  },
  { _id: false }
);

const EquipmentRentalSchema = new Schema<IEquipmentRentalDocument>(
  {
    rentalNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    items: {
      type: [RentalItemSchema],
      default: [],
    },
    equipmentId: {
      type: Schema.Types.ObjectId,
      ref: "RentalEquipment",
      index: true,
    },
    equipmentSnapshot: {
      name: { type: String, trim: true },
      code: { type: String, trim: true },
    },
    customerName: {
      type: String,
      required: [true, "Customer name is required"],
      trim: true,
      maxlength: 120,
    },
    customerPhone: {
      type: String,
      trim: true,
      maxlength: 20,
    },
    issueDate: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    dailyRate: {
      type: Number,
      required: true,
      min: 0,
    },
    agreementAccepted: {
      type: Boolean,
      required: true,
      default: true,
    },
    status: {
      type: String,
      enum: ["ACTIVE", "RETURNED"],
      default: "ACTIVE",
      index: true,
    },
    returnDate: { type: Date },
    returnCondition: {
      type: String,
      enum: ["GOOD", "DAMAGED"],
    },
    rentalDays: { type: Number, min: 1 },
    totalAmount: { type: Number, min: 0 },
    amountReceived: { type: Number, default: 0, min: 0 },
    balanceDue: { type: Number, default: 0, min: 0 },
    invoiceId: {
      type: Schema.Types.ObjectId,
      ref: "Sale",
      index: true,
    },
    invoiceNumber: { type: String, trim: true, uppercase: true },
    notes: { type: String, trim: true, maxlength: 500 },
    issuedById: { type: Schema.Types.ObjectId, ref: "User" },
    issuedByName: { type: String },
    returnedById: { type: Schema.Types.ObjectId, ref: "User" },
    returnedByName: { type: String },
    returnedAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_, ret: any) => {
        ret.id = ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

EquipmentRentalSchema.index({ "items.equipmentId": 1 });

export const EquipmentRental: Model<IEquipmentRentalDocument> =
  mongoose.models.EquipmentRental ||
  mongoose.model<IEquipmentRentalDocument>("EquipmentRental", EquipmentRentalSchema);
