import mongoose, { Schema, Document, Model } from "mongoose";
import type { RentalEquipmentAvailability, RentalEquipmentStatus } from "@/types/rental";

export interface IRentalEquipmentDocument extends Document {
  name: string;
  code?: string;
  dailyRate: number;
  status: RentalEquipmentStatus;
  availability: RentalEquipmentAvailability;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const RentalEquipmentSchema = new Schema<IRentalEquipmentDocument>(
  {
    name: {
      type: String,
      required: [true, "Equipment name is required"],
      trim: true,
      maxlength: 120,
    },
    code: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    dailyRate: {
      type: Number,
      required: [true, "Daily rental rate is required"],
      min: [0, "Daily rate cannot be negative"],
    },
    status: {
      type: String,
      enum: ["ACTIVE", "INACTIVE"],
      default: "ACTIVE",
      index: true,
    },
    availability: {
      type: String,
      enum: ["AVAILABLE", "RENTED", "DAMAGED"],
      default: "AVAILABLE",
      index: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
    },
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

export const RentalEquipment: Model<IRentalEquipmentDocument> =
  mongoose.models.RentalEquipment ||
  mongoose.model<IRentalEquipmentDocument>("RentalEquipment", RentalEquipmentSchema);

