"use client";

import * as React from "react";
import { ClipboardCheck, Plus, RefreshCw, CheckCircle2, XCircle, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";

export default function WarehouseAuditPage() {
  const toast = useToast();
  const [locations, setLocations] = React.useState<any[]>([]);
  const [sessions, setSessions] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [locationFilter, setLocationFilter] = React.useState("");
  const [refreshKey, setRefreshKey] = React.useState(0);

  // Start Audit Modal
  const [startOpen, setStartOpen] = React.useState(false);
  const [newLocationId, setNewLocationId] = React.useState("");
  const [newTitle, setNewTitle] = React.useState("Warehouse Physical Stock Audit");
  const [newNotes, setNewNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  // Active Count Modal
  const [activeSession, setActiveSession] = React.useState<any>(null);
  const [countedMap, setCountedMap] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    fetch("/api/warehouse/locations?status=ACTIVE", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.data?.locations) setLocations(j.data.locations);
      })
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    let ignore = false;
    setLoading(true);
    const params = new URLSearchParams();
    if (locationFilter) params.set("locationId", locationFilter);
    fetch(`/api/warehouse/audit?${params.toString()}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!ignore && j?.data?.sessions) setSessions(j.data.sessions);
      })
      .catch(() => {})
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [locationFilter, refreshKey]);

  const handleStartAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/warehouse/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          locationId: newLocationId,
          title: newTitle.trim(),
          notes: newNotes.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Failed to start audit");
      toast.success(`Audit session ${json.data?.session?.sessionNumber} created.`);
      setStartOpen(false);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to start audit");
    } finally {
      setSubmitting(false);
    }
  };

  const openSessionEditor = (sess: any) => {
    const map: Record<string, string> = {};
    for (const it of sess.items || []) {
      map[it.productId] = String(it.countedStock);
    }
    setCountedMap(map);
    setActiveSession(sess);
  };

  const handleSaveOrSubmit = async (action: "save" | "submit") => {
    if (!activeSession || submitting) return;
    setSubmitting(true);
    try {
      const items = (activeSession.items || []).map((it: any) => ({
        productId: it.productId,
        countedStock: parseFloat(countedMap[it.productId] ?? String(it.countedStock)) || 0,
      }));
      const res = await fetch("/api/warehouse/audit", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          sessionId: activeSession._id,
          action,
          items,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Failed to update audit");
      toast.success(action === "submit" ? "Audit submitted for approval." : "Draft counts saved.");
      setActiveSession(null);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update audit");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (sessionId: string, action: "approve" | "reject") => {
    try {
      const res = await fetch("/api/warehouse/audit", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ sessionId, action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Decision failed");
      toast.success(
        action === "approve"
          ? "Audit approved and warehouse stock updated atomically."
          : "Audit rejected."
      );
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Decision failed");
    }
  };

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <ClipboardCheck className="h-6 w-6 text-[#176B3A] shrink-0" />
          <span>Warehouse Stock Audit</span>
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            className="h-9 rounded-md border border-slate-300 px-3 text-xs bg-white text-slate-700"
          >
            <option value="">All Locations</option>
            {locations.map((l) => (
              <option key={l._id} value={l._id}>
                {l.name} ({l.code})
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshKey((k) => k + 1)}
            disabled={loading}
            className="gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => setStartOpen(true)}
            className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <Plus className="h-4 w-4" />
            New Audit Session
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)
        ) : sessions.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            No warehouse stock audit sessions yet. Start an audit session to verify physical counts.
          </div>
        ) : (
          sessions.map((s) => (
            <div
              key={s._id}
              className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-sm text-slate-900">
                    {s.sessionNumber}
                  </span>
                  <Badge
                    variant={
                      s.status === "APPROVED"
                        ? "success"
                        : s.status === "REJECTED"
                        ? "danger"
                        : s.status === "SUBMITTED"
                        ? "warning"
                        : "neutral"
                    }
                    size="sm"
                  >
                    {s.status}
                  </Badge>
                  <span className="text-xs font-semibold text-emerald-700">{s.locationName}</span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  {s.title} &bull; {s.items?.length || 0} product(s) &bull; Created by {s.createdByName}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {s.status === "DRAFT" && (
                  <Button size="sm" variant="outline" onClick={() => openSessionEditor(s)} className="h-8 text-xs">
                    Enter Counts
                  </Button>
                )}
                {s.status === "SUBMITTED" && (
                  <>
                    <Button
                      size="sm"
                      onClick={() => handleDecision(s._id, "approve")}
                      className="h-8 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleDecision(s._id, "reject")}
                      className="h-8 text-xs gap-1 text-rose-600 border-rose-200 hover:bg-rose-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* New Audit Modal */}
      <Dialog
        open={startOpen}
        onOpenChange={(v) => {
          if (!v && !submitting) setStartOpen(false);
        }}
        title="Start Warehouse Stock Audit"
        maxWidth="sm"
      >
        <form onSubmit={handleStartAudit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Target Warehouse Location *
            </label>
            <select
              value={newLocationId}
              onChange={(e) => setNewLocationId(e.target.value)}
              required
              className="w-full h-10 rounded-md border border-slate-300 px-3 text-sm bg-white"
            >
              <option value="">-- Select Location --</option>
              {locations.map((l) => (
                <option key={l._id} value={l._id}>
                  {l.name} ({l.type})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Audit Title *</label>
            <Input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} required />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <Input value={newNotes} onChange={(e) => setNewNotes(e.target.value)} placeholder="Optional" />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" size="sm" onClick={() => setStartOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={submitting} className="bg-emerald-600 hover:bg-emerald-700 text-white">
              {submitting ? "Starting..." : "Start Audit"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Enter Counts Modal */}
      <Dialog
        open={Boolean(activeSession)}
        onOpenChange={(v) => {
          if (!v && !submitting) setActiveSession(null);
        }}
        title={`Enter Physical Counts: ${activeSession?.sessionNumber || ""}`}
        description={`Location: ${activeSession?.locationName || ""}`}
        maxWidth="lg"
      >
        {activeSession && (
          <div className="space-y-4">
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-[55vh] overflow-y-auto">
              {(activeSession.items || []).map((it: any) => {
                const counted = parseFloat(countedMap[it.productId] ?? String(it.countedStock)) || 0;
                const variance = Number((counted - it.systemStockAtStart).toFixed(2));
                return (
                  <div key={it.productId} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">{it.productName}</div>
                      <div className="text-[11px] text-slate-500">
                        Expected: <strong>{it.systemStockAtStart} {it.unit}</strong> &bull; Variance:{" "}
                        <span className={variance === 0 ? "text-slate-600" : variance > 0 ? "text-emerald-700 font-bold" : "text-rose-600 font-bold"}>
                          {variance > 0 ? `+${variance}` : variance} {it.unit}
                        </span>
                      </div>
                    </div>
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      value={countedMap[it.productId] ?? ""}
                      onChange={(e) =>
                        setCountedMap((prev) => ({ ...prev, [it.productId]: e.target.value }))
                      }
                      className="w-full sm:w-28 h-8 text-right font-semibold"
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2 border-t border-slate-100">
              <Button type="button" variant="outline" size="sm" onClick={() => setActiveSession(null)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => handleSaveOrSubmit("save")} disabled={submitting}>
                Save Draft
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => handleSaveOrSubmit("submit")}
                disabled={submitting}
                className="gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Send className="h-3.5 w-3.5" />
                Submit for Approval
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}

