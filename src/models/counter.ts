import mongoose, { Document, Model, Schema } from "mongoose";

export interface ICounterDocument extends Document<string> {
  _id: string;
  seq: number;
  updatedAt: Date;
}

const CounterSchema = new Schema<ICounterDocument>(
  {
    _id: {
      type: String,
      required: true,
    },
    seq: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: { createdAt: false, updatedAt: true },
  }
);

export const Counter: Model<ICounterDocument> =
  mongoose.models.Counter ||
  mongoose.model<ICounterDocument>("Counter", CounterSchema);

