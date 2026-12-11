"use client";

import * as React from "react";
import { DayPicker, type DateRange } from "react-day-picker";
import "react-day-picker/style.css";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatDDMMYYYY, localDateToYmd, ymdToLocalDate } from "@/lib/date-periods";

interface DateRangeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  startDate: string;
  endDate: string;
  onApply: (startDate: string, endDate: string) => void;
  onClear: () => void;
}

export function DateRangeDialog({
  open,
  onOpenChange,
  startDate,
  endDate,
  onApply,
  onClear,
}: DateRangeDialogProps) {
  const [draftRange, setDraftRange] = React.useState<DateRange | undefined>(undefined);
  const [rangeError, setRangeError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setDraftRange({
        from: ymdToLocalDate(startDate),
        to: ymdToLocalDate(endDate),
      });
      setRangeError(null);
    }
  }, [open, startDate, endDate]);

  const handleApply = () => {
    if (!draftRange?.from) {
      setRangeError("Please select a start date.");
      return;
    }
    const fromDate = draftRange.from;
    const toDate = draftRange.to || draftRange.from;
    if (toDate < fromDate) {
      setRangeError("End date cannot be earlier than start date.");
      return;
    }
    onApply(localDateToYmd(fromDate), localDateToYmd(toDate));
    onOpenChange(false);
  };

  const handleClear = () => {
    setDraftRange(undefined);
    setRangeError(null);
    onClear();
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Select Date Range"
      description="Choose a start and end date to filter purchase records."
      maxWidth="sm"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
            <span className="block text-[10px] uppercase tracking-wide text-slate-400">
              From Date
            </span>
            <span className="font-semibold text-slate-900 tabular-nums">
              {draftRange?.from ? formatDDMMYYYY(localDateToYmd(draftRange.from)) : "Select start"}
            </span>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
            <span className="block text-[10px] uppercase tracking-wide text-slate-400">
              To Date
            </span>
            <span className="font-semibold text-slate-900 tabular-nums">
              {draftRange?.to
                ? formatDDMMYYYY(localDateToYmd(draftRange.to))
                : draftRange?.from
                  ? formatDDMMYYYY(localDateToYmd(draftRange.from))
                  : "Select end"}
            </span>
          </div>
        </div>

        <div
          className="flex justify-center rounded-lg border border-slate-200 bg-white p-2 overflow-x-auto"
          style={
            {
              "--rdp-accent-color": "#176B3A",
              "--rdp-accent-background-color": "#ecfdf5",
              "--rdp-range_middle-background-color": "#dcfce7",
              "--rdp-range_middle-color": "#14532d",
            } as React.CSSProperties
          }
        >
          <DayPicker
            mode="range"
            selected={draftRange}
            onSelect={(range) => {
              setDraftRange(range);
              setRangeError(null);
            }}
          />
        </div>

        {rangeError && (
          <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {rangeError}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClear}
            className="text-xs"
          >
            Clear
          </Button>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleApply}
              className="text-xs bg-[#176B3A] hover:bg-[#12552e] text-white"
            >
              Apply
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

