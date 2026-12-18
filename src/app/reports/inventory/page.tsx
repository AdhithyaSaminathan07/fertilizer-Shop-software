"use client";

import * as React from "react";
import Link from "next/link";
import {
  Package,
  RefreshCw,
  TrendingUp,
  AlertTriangle,
  XCircle,
  Clock,
  Layers,
  ArrowLeftRight,
  Calendar,
  ExternalLink,
  Box,
  Search,
  MapPin,
  ArrowUpDown,
  AlertCircle,
} from "lucide-react";
import { RecordsNav } from "@/components/records/records-nav";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { DateRangeDialog } from "@/components/ui/date-range-dialog";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getKolkataTodayYmd,
  getKolkataThisWeekRangeYmd,
  getKolkataThisMonthRangeYmd,
  formatDDMMYYYY,
} from "@/lib/date-periods";

type MovPeriodPreset = "ALL" | "TODAY" | "YESTERDAY" | "THIS_WEEK" | "THIS_MONTH" | "CUSTOM";
type ExpiryTab = "ALL" | "EXPIRED" | "EXPIRING_7D" | "EXPIRING_30D" | "EXPIRING_60D";

function getKolkataYesterdayYmd(): string {
  const todayYmd = getKolkataTodayYmd();
  const [y, m, d] = todayYmd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

function formatMovementMeta(type: string, direction?: string) {
  switch (type) {
    case "PURCHASE_INWARD":
      return { label: "Purchase / GRN", variant: "success" as const, isIn: true };
    case "SALE_DEDUCTION":
      return { label: "Sale Deduction", variant: "info" as const, isIn: false };
    case "SALE_CANCELLATION_RESTORE":
      return { label: "Sale Cancelled", variant: "neutral" as const, isIn: true };
    case "TRANSFER_OUT":
      return { label: "Transfer Dispatch", variant: "warning" as const, isIn: false };
    case "TRANSFER_IN":
      return { label: "Transfer Receipt", variant: "agri" as const, isIn: true };
    case "OPENING_STOCK":
      return { label: "Opening Stock", variant: "agri" as const, isIn: true };
    case "DAMAGED_GOODS":
    case "DAMAGE_WRITEOFF":
      return { label: "Damage Write-off", variant: "danger" as const, isIn: false };
    case "EXPIRED_GOODS":
    case "EXPIRED_WRITEOFF":
      return { label: "Expired Write-off", variant: "danger" as const, isIn: false };
    default:
      return {
        label: type.replace(/_/g, " "),
        variant: direction === "IN" ? ("success" as const) : ("warning" as const),
        isIn: direction === "IN",
      };
  }
}

export default function InventoryAnalyticsPage() {
  // Core datasets
  const [overview, setOverview] = React.useState<any>(null);
  const [valuation, setValuation] = React.useState<any>(null);
  const [lowStockAll, setLowStockAll] = React.useState<any[]>([]);
  const [locationStockItems, setLocationStockItems] = React.useState<any[]>([]);
  const [locations, setLocations] = React.useState<any[]>([]);
  const [categories, setCategories] = React.useState<any[]>([]);
  const [movements, setMovements] = React.useState<any[]>([]);

  // Loading & error states
  const [loading, setLoading] = React.useState(true);
  const [movementsLoading, setMovementsLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState("");
  const [movementsError, setMovementsError] = React.useState("");
  const [refreshKey, setRefreshKey] = React.useState(0);

  // Global location filter ("ALL" | retailLocId | warehouseLocId)
  const [locationFilter, setLocationFilter] = React.useState("ALL");

  // Section 2: Retail Valuation controls
  const [valCategory, setValCategory] = React.useState("ALL");
  const [valSearch, setValSearch] = React.useState("");
  const [valSortBy, setValSortBy] = React.useState<"value_desc" | "value_asc" | "qty_desc" | "qty_asc">("value_desc");

  // Section 3: Low Stock & Replenishment controls
  const [lowSearch, setLowSearch] = React.useState("");
  const [lowCategory, setLowCategory] = React.useState("ALL");
  const [lowStatus, setLowStatus] = React.useState<"SHORTAGES" | "OUT_OF_STOCK" | "LOW_STOCK" | "ADEQUATE" | "ALL">("SHORTAGES");
  const [lowSort, setLowSort] = React.useState<"criticality" | "shortage_desc">("criticality");

  // Section 4: Expiry Management controls
  const [expiryTab, setExpiryTab] = React.useState<ExpiryTab>("ALL");

  // Section 5: Stock Movement Analytics controls
  const [movPeriod, setMovPeriod] = React.useState<MovPeriodPreset>("THIS_MONTH");
  const [movStartDate, setMovStartDate] = React.useState(() => getKolkataThisMonthRangeYmd().startDate);
  const [movEndDate, setMovEndDate] = React.useState(() => getKolkataThisMonthRangeYmd().endDate);
  const [movCustomOpen, setMovCustomOpen] = React.useState(false);
  const [movSearch, setMovSearch] = React.useState("");
  const [movType, setMovType] = React.useState("ALL");
  const [movPage, setMovPage] = React.useState(1);

  // Section 6: Stock by Unit category filter
  const [unitCategoryFilter, setUnitCategoryFilter] = React.useState("ALL");

  const valuationDateLabel = React.useMemo(() => formatDDMMYYYY(getKolkataTodayYmd()), []);

  const scrollToSection = (id: string) => {
    if (typeof document !== "undefined") {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Load core analytics
  React.useEffect(() => {
    let ignore = false;
    async function loadCore() {
      setLoading(true);
      setErrorMsg("");
      try {
        const [ovRes, valRes, lowRes, wsRes, locRes, catRes] = await Promise.all([
          fetch("/api/inventory/overview", { credentials: "same-origin" }),
          fetch("/api/inventory/valuation", { credentials: "same-origin" }),
          fetch("/api/inventory/low-stock?stockStatus=ALL", { credentials: "same-origin" }),
          fetch("/api/warehouse/stock?includeRetail=true", { credentials: "same-origin" }),
          fetch("/api/warehouse/locations?status=ACTIVE", { credentials: "same-origin" }),
          fetch("/api/categories?status=ACTIVE&limit=100", { credentials: "same-origin" }),
        ]);

        if (ignore) return;

        if (!ovRes.ok && !valRes.ok) {
          setErrorMsg("Unable to load inventory analytics. Please verify permissions or refresh.");
        }

        if (ovRes.ok) {
          const j = await ovRes.json();
          if (j.success && j.data) setOverview(j.data);
        }
        if (valRes.ok) {
          const j = await valRes.json();
          if (j.success && j.data) setValuation(j.data);
        }
        if (lowRes.ok) {
          const j = await lowRes.json();
          if (j.success && Array.isArray(j.data?.items)) setLowStockAll(j.data.items);
        }
        if (wsRes.ok) {
          const j = await wsRes.json();
          if (j.success && Array.isArray(j.data?.items)) setLocationStockItems(j.data.items);
        }
        if (locRes.ok) {
          const j = await locRes.json();
          if (j.success && Array.isArray(j.data?.locations)) setLocations(j.data.locations);
        }
        if (catRes.ok) {
          const j = await catRes.json();
          if (j.success && Array.isArray(j.data?.categories)) setCategories(j.data.categories);
        }
      } catch {
        if (!ignore) setErrorMsg("Network error while loading inventory analytics.");
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    loadCore();
    return () => {
      ignore = true;
    };
  }, [refreshKey]);

  // Load Stock Movements (unified Retail + Warehouse + Transfers)
  React.useEffect(() => {
    let ignore = false;
    async function loadMovements() {
      setMovementsLoading(true);
      setMovementsError("");
      try {
        const params = new URLSearchParams();
        if (locationFilter !== "ALL") params.set("locationId", locationFilter);
        if (movType !== "ALL") params.set("movementType", movType);
        if (movStartDate) params.set("startDate", movStartDate);
        if (movEndDate) params.set("endDate", movEndDate);

        const res = await fetch(`/api/warehouse/movements?${params.toString()}`, {
          credentials: "same-origin",
        });
        const json = await res.json();
        if (!ignore) {
          if (res.ok && json.success && Array.isArray(json.data?.movements)) {
            setMovements(json.data.movements);
          } else {
            setMovements([]);
            if (res.status === 403) {
              setMovementsError("Movement history requires warehouse or inventory read permission.");
            }
          }
        }
      } catch {
        if (!ignore) setMovementsError("Failed to load stock movements.");
      } finally {
        if (!ignore) setMovementsLoading(false);
      }
    }
    loadMovements();
    return () => {
      ignore = true;
    };
  }, [locationFilter, movType, movStartDate, movEndDate, refreshKey]);

  // Derived: Retail Valuation filtered & sorted
  const filteredValProducts = React.useMemo(() => {
    const list = [...(valuation?.byProduct || [])];
    const q = valSearch.trim().toLowerCase();
    const filtered = list.filter((p) => {
      if (valCategory !== "ALL" && p.categoryName !== valCategory) return false;
      if (q && !p.name.toLowerCase().includes(q) && !(p.sku || "").toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    filtered.sort((a, b) => {
      if (valSortBy === "value_asc") return a.valuation - b.valuation;
      if (valSortBy === "qty_desc") return b.currentStock - a.currentStock;
      if (valSortBy === "qty_asc") return a.currentStock - b.currentStock;
      return b.valuation - a.valuation;
    });
    return filtered;
  }, [valuation, valCategory, valSearch, valSortBy]);

  // Derived: Low Stock & Replenishment
  const filteredLowStock = React.useMemo(() => {
    const q = lowSearch.trim().toLowerCase();
    const list = lowStockAll
      .map((it) => ({
        ...it,
        shortage: Math.max(0, Number(((it.minStockThreshold || 0) - (it.currentStock || 0)).toFixed(2))),
      }))
      .filter((it) => {
        if (lowStatus === "SHORTAGES") {
          if (it.stockStatus !== "OUT_OF_STOCK" && it.stockStatus !== "LOW_STOCK") return false;
        } else if (lowStatus !== "ALL" && it.stockStatus !== lowStatus) {
          return false;
        }
        if (lowCategory !== "ALL" && it.categoryName !== lowCategory) return false;
        if (q && !it.name.toLowerCase().includes(q) && !(it.sku || "").toLowerCase().includes(q)) {
          return false;
        }
        return true;
      });

    list.sort((a, b) => {
      if (lowSort === "shortage_desc") return b.shortage - a.shortage;
      const rank: Record<string, number> = { OUT_OF_STOCK: 0, LOW_STOCK: 1, ADEQUATE: 2 };
      if (rank[a.stockStatus] !== rank[b.stockStatus]) return rank[a.stockStatus] - rank[b.stockStatus];
      return b.shortage - a.shortage;
    });
    return list;
  }, [lowStockAll, lowStatus, lowCategory, lowSearch, lowSort]);

  // Derived: Expiry Management (Retail + Warehouses, respecting locationFilter, excluding 0 qty)
  const expiryBatches = React.useMemo(() => {
    return locationStockItems
      .filter((it) => {
        if (!it.expiryDate || Number(it.availableQuantity || 0) <= 0) return false;
        if (locationFilter !== "ALL" && it.locationId !== locationFilter) return false;
        return true;
      })
      .sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime());
  }, [locationStockItems, locationFilter]);

  const expiryCounts = React.useMemo(() => {
    const expired = expiryBatches.filter((b) => b.expiryStatus === "EXPIRED");
    const d7 = expiryBatches.filter((b) => b.expiryStatus === "EXPIRING_7D");
    const d30 = expiryBatches.filter((b) => b.expiryStatus === "EXPIRING_30D");
    const d60 = expiryBatches.filter((b) => b.expiryStatus === "EXPIRING_60D");
    return {
      allNearOrExpired: [...expired, ...d7, ...d30, ...d60],
      expired,
      d7,
      d30,
      d60,
    };
  }, [expiryBatches]);

  const visibleExpiryBatches = React.useMemo(() => {
    if (expiryTab === "EXPIRED") return expiryCounts.expired;
    if (expiryTab === "EXPIRING_7D") return expiryCounts.d7;
    if (expiryTab === "EXPIRING_30D") return expiryCounts.d30;
    if (expiryTab === "EXPIRING_60D") return expiryCounts.d60;
    return expiryBatches;
  }, [expiryTab, expiryBatches, expiryCounts]);

  // Derived: Stock by Unit (filtered by locationFilter & unitCategoryFilter)
  const stockByUnitRows = React.useMemo(() => {
    const unitMap = new Map<
      string,
      { unit: string; totalQuantity: number; inTransitQuantity: number; products: Set<string>; valuation: number }
    >();

    for (const it of locationStockItems) {
      if (locationFilter !== "ALL" && it.locationId !== locationFilter) continue;
      if (unitCategoryFilter !== "ALL" && it.categoryName !== unitCategoryFilter) continue;
      const uKey = it.unit || "PCS";
      const entry = unitMap.get(uKey) || {
        unit: uKey,
        totalQuantity: 0,
        inTransitQuantity: 0,
        products: new Set<string>(),
        valuation: 0,
      };
      entry.totalQuantity = Math.round((entry.totalQuantity + Number(it.availableQuantity || 0) + Number.EPSILON) * 100) / 100;
      entry.inTransitQuantity = Math.round((entry.inTransitQuantity + Number(it.inTransitQuantity || 0) + Number.EPSILON) * 100) / 100;
      entry.valuation = Math.round((entry.valuation + Number(it.valuation || 0) + Number.EPSILON) * 100) / 100;
      if (it.productId) entry.products.add(it.productId);
      unitMap.set(uKey, entry);
    }

    return Array.from(unitMap.values())
      .map((u) => ({
        unit: u.unit,
        totalQuantity: u.totalQuantity,
        inTransitQuantity: u.inTransitQuantity,
        productCount: u.products.size,
        valuation: u.valuation,
      }))
      .sort((a, b) => a.unit.localeCompare(b.unit));
  }, [locationStockItems, locationFilter, unitCategoryFilter]);

  // Derived: Stock Movements search & unit-separated In/Out totals
  const filteredMovements = React.useMemo(() => {
    const q = movSearch.trim().toLowerCase();
    return movements.filter((m) => {
      if (!q) return true;
      return (
        (m.productName || "").toLowerCase().includes(q) ||
        (m.sku || "").toLowerCase().includes(q) ||
        (m.reference || "").toLowerCase().includes(q)
      );
    });
  }, [movements, movSearch]);

  const movementTotalsByUnit = React.useMemo(() => {
    const map = new Map<string, { unit: string; inQty: number; outQty: number }>();
    for (const m of filteredMovements) {
      const u = m.unit || "PCS";
      const cur = map.get(u) || { unit: u, inQty: 0, outQty: 0 };
      const qty = Number(m.quantity || 0);
      if (m.direction === "IN") cur.inQty = Math.round((cur.inQty + qty + Number.EPSILON) * 100) / 100;
      else cur.outQty = Math.round((cur.outQty + qty + Number.EPSILON) * 100) / 100;
      map.set(u, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.unit.localeCompare(b.unit));
  }, [filteredMovements]);

  const movLimit = 15;
  const movTotalPages = Math.max(1, Math.ceil(filteredMovements.length / movLimit));
  const paginatedMovements = filteredMovements.slice((movPage - 1) * movLimit, movPage * movLimit);

  const totalRetailVal = Number(valuation?.totalValuation ?? overview?.totalInventoryValuation ?? 0);

  return (
    <div className="space-y-4 pb-6 min-w-0">
      {/* Header & Global Location Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Package className="h-5 w-5 sm:h-6 sm:w-6 text-[#176B3A] shrink-0" />
            <span>Inventory Analytics</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Retail valuation, replenishment alerts, batch expiry risk, and multi-location stock movements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 h-9">
            <MapPin className="w-3.5 h-3.5 text-[#176B3A] shrink-0" />
            <select
              value={locationFilter}
              onChange={(e) => {
                setLocationFilter(e.target.value);
                setMovPage(1);
              }}
              aria-label="Filter by stock location"
              className="text-xs font-medium text-slate-800 bg-transparent focus:outline-none"
            >
              <option value="ALL">All Locations</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.type === "RETAIL" ? `Retail Inventory (${loc.name})` : `Warehouse: ${loc.name}`}
                </option>
              ))}
            </select>
          </div>
          <Link href="/inventory">
            <Button variant="outline" size="sm" leftIcon={<ExternalLink className="h-3.5 w-3.5" />}>
              Inventory
            </Button>
          </Link>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshKey((k) => k + 1)}
            disabled={loading}
            leftIcon={<RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Report Tabs */}
      <RecordsNav />

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 1. Dashboard Overview (6 Clickable KPIs) */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <button
            type="button"
            onClick={() => scrollToSection("sec-valuation")}
            className="text-left rounded-xl border border-slate-200/80 bg-white p-3 shadow-xs hover:border-[#176B3A] transition-colors"
          >
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 truncate">
                Active Products
              </p>
              <Package className="w-3.5 h-3.5 text-[#176B3A] shrink-0" />
            </div>
            <p className="mt-1.5 text-lg font-bold text-slate-900">
              {overview?.totalActiveProducts || 0}
            </p>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection("sec-valuation")}
            className="text-left rounded-xl border border-emerald-200/80 bg-white p-3 shadow-xs hover:border-[#176B3A] transition-colors"
          >
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800 truncate">
                Retail Valuation
              </p>
              <TrendingUp className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            </div>
            <p className="mt-1.5 text-base sm:text-lg font-bold text-emerald-700 truncate">
              ₹{totalRetailVal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setLowStatus("LOW_STOCK");
              scrollToSection("sec-low-stock");
            }}
            className="text-left rounded-xl border border-amber-200/80 bg-white p-3 shadow-xs hover:border-amber-500 transition-colors"
          >
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-800 truncate">
                Low Stock
              </p>
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            </div>
            <p className="mt-1.5 text-lg font-bold text-amber-700">
              {overview?.lowStockCount || 0}
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setLowStatus("OUT_OF_STOCK");
              scrollToSection("sec-low-stock");
            }}
            className="text-left rounded-xl border border-rose-200/80 bg-white p-3 shadow-xs hover:border-rose-500 transition-colors"
          >
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-800 truncate">
                Out of Stock
              </p>
              <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            </div>
            <p className="mt-1.5 text-lg font-bold text-rose-700">
              {overview?.outOfStockCount || 0}
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setExpiryTab("EXPIRING_30D");
              scrollToSection("sec-expiry");
            }}
            className="text-left rounded-xl border border-amber-200/80 bg-white p-3 shadow-xs hover:border-amber-500 transition-colors"
          >
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-800 truncate">
                Near Expiry (Retail)
              </p>
              <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            </div>
            <p className="mt-1.5 text-lg font-bold text-amber-700">
              {overview?.nearExpiryBatchesCount || 0}
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setExpiryTab("EXPIRED");
              scrollToSection("sec-expiry");
            }}
            className="text-left rounded-xl border border-rose-200/80 bg-white p-3 shadow-xs hover:border-rose-500 transition-colors"
          >
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-800 truncate">
                Expired (Retail)
              </p>
              <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            </div>
            <p className="mt-1.5 text-lg font-bold text-rose-700">
              {overview?.expiredBatchesCount || 0}
            </p>
          </button>
        </div>
      )}

      {/* 6. Stock by Unit (Unit-Separated, Filterable by Location & Category) */}
      <Card id="sec-units" className="p-3.5 bg-white border border-slate-200/80 shadow-xs space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Box className="w-4 h-4 text-[#176B3A]" />
              Stock by Unit (Unit-Separated)
            </h2>
            <p className="text-[11px] text-slate-500">
              Compatible units are never combined. Respects selected location and category.
            </p>
          </div>
          <select
            value={unitCategoryFilter}
            onChange={(e) => setUnitCategoryFilter(e.target.value)}
            aria-label="Filter stock by unit by category"
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 sm:w-44"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c._id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {stockByUnitRows.length === 0 ? (
          <p className="text-xs text-slate-500 py-1">No stock found for the selected location/category.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
            {stockByUnitRows.map((u) => (
              <div key={u.unit} className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{u.unit}</p>
                <p className="text-base font-bold text-slate-900 mt-0.5">{u.totalQuantity}</p>
                <p className="text-[11px] text-slate-500">{u.productCount} products</p>
                <p className="text-[11px] font-mono font-semibold text-emerald-700 mt-0.5">
                  ₹{u.valuation.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </p>
                {u.inTransitQuantity > 0 && (
                  <p className="text-[10px] text-amber-700 font-medium">
                    In-Transit: {u.inTransitQuantity}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* 2. Retail Stock Valuation */}
      <Card id="sec-valuation" className="p-3.5 sm:p-4 bg-white border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-[#176B3A]" />
              Retail Stock Valuation
            </h2>
            <p className="text-[11px] text-slate-500">
              Valuation Date: <strong className="text-slate-700">{valuationDateLabel}</strong> · Retail Shop only (excludes Warehouse stock)
            </p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Total Retail Value</p>
            <p className="text-lg font-bold text-[#176B3A] font-mono">
              ₹{totalRetailVal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
          </div>
        </div>

        {/* Category Valuation Bars */}
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-600">Category-wise Valuation</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {(valuation?.byCategory || []).map((cat: any) => {
              const pct = totalRetailVal > 0 ? Math.min(100, Math.round((cat.valuation / totalRetailVal) * 100)) : 0;
              return (
                <div key={cat.categoryId} className="rounded-lg border border-slate-200 bg-slate-50/50 p-2.5 space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-semibold text-slate-800 truncate">
                      {cat.categoryName} ({cat.productCount})
                    </span>
                    <span className="font-mono font-bold text-slate-900 shrink-0">
                      ₹{Number(cat.valuation || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div className="h-full rounded-full bg-[#2E9D59]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Valuation Controls & Top 10 Products */}
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={valSearch}
              onChange={(e) => setValSearch(e.target.value)}
              placeholder="Search retail valuation by product or SKU..."
              className="pl-8 h-8 text-xs bg-slate-50"
            />
          </div>
          <select
            value={valCategory}
            onChange={(e) => setValCategory(e.target.value)}
            aria-label="Filter valuation by category"
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c._id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={valSortBy}
            onChange={(e) => setValSortBy(e.target.value as any)}
            aria-label="Sort valuation products"
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
          >
            <option value="value_desc">Value: High to Low</option>
            <option value="value_asc">Value: Low to High</option>
            <option value="qty_desc">Qty: High to Low</option>
            <option value="qty_asc">Qty: Low to High</option>
          </select>
        </div>

        <div className="hidden md:block overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>SKU</TableHead>
                <TableHead className="text-right">Quantity</TableHead>
                <TableHead className="text-right">Avg Unit Cost</TableHead>
                <TableHead className="text-right">Total Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredValProducts.slice(0, 10).map((p) => (
                <TableRow key={p.productId} className="hover:bg-slate-50/70">
                  <TableCell className="text-xs font-semibold text-slate-900">{p.name}</TableCell>
                  <TableCell className="text-xs font-mono text-slate-500">{p.sku}</TableCell>
                  <TableCell className="text-right text-xs font-medium">
                    {p.currentStock} {p.primaryUnit}
                  </TableCell>
                  <TableCell className="text-right text-xs font-mono text-slate-600">
                    ₹{Number(p.averageUnitCost || 0).toFixed(2)}
                  </TableCell>
                  <TableCell className="text-right text-xs font-mono font-bold text-[#176B3A]">
                    ₹{Number(p.valuation || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 md:hidden">
          {filteredValProducts.slice(0, 10).map((p) => (
            <div key={p.productId} className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 text-xs space-y-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-slate-900 truncate">{p.name}</span>
                <span className="font-mono font-bold text-[#176B3A] shrink-0">
                  ₹{Number(p.valuation || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                {p.sku} · {p.currentStock} {p.primaryUnit} @ ₹{Number(p.averageUnitCost || 0).toFixed(2)}
              </p>
            </div>
          ))}
        </div>
      </Card>

      {/* 3. Low Stock & Replenishment */}
      <Card id="sec-low-stock" className="p-3.5 sm:p-4 bg-white border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Low Stock &amp; Replenishment ({filteredLowStock.length})
            </h2>
            <p className="text-[11px] text-slate-500">
              Retail stock levels compared against configured product reorder thresholds.
            </p>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
            {(
              [
                { key: "SHORTAGES", label: "Shortages Only" },
                { key: "OUT_OF_STOCK", label: "Out of Stock" },
                { key: "LOW_STOCK", label: "Low Stock" },
                { key: "ADEQUATE", label: "Healthy Stock" },
                { key: "ALL", label: "All" },
              ] as const
            ).map((st) => (
              <button
                key={st.key}
                type="button"
                onClick={() => setLowStatus(st.key)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  lowStatus === st.key
                    ? "bg-[#176B3A] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={lowSearch}
              onChange={(e) => setLowSearch(e.target.value)}
              placeholder="Search product name or SKU..."
              className="pl-8 h-8 text-xs bg-slate-50"
            />
          </div>
          <select
            value={lowCategory}
            onChange={(e) => setLowCategory(e.target.value)}
            aria-label="Filter low stock by category"
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c._id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setLowSort((s) => (s === "criticality" ? "shortage_desc" : "criticality"))}
            leftIcon={<ArrowUpDown className="w-3.5 h-3.5" />}
            className="h-8 text-xs"
          >
            Sort: {lowSort === "criticality" ? "Criticality" : "Shortage"}
          </Button>
        </div>

        {filteredLowStock.length === 0 ? (
          <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            No products match this stock status filter.
          </p>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead className="text-right">Current Qty</TableHead>
                    <TableHead className="text-right">Reorder Threshold</TableHead>
                    <TableHead className="text-right">Shortage</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredLowStock.map((it) => (
                    <TableRow key={it.productId} className="hover:bg-slate-50/70">
                      <TableCell className="text-xs font-semibold text-slate-900">{it.name}</TableCell>
                      <TableCell className="text-xs font-mono text-slate-500">{it.sku}</TableCell>
                      <TableCell className="text-right text-xs font-bold">
                        {it.currentStock} {it.primaryUnit}
                      </TableCell>
                      <TableCell className="text-right text-xs text-slate-600">
                        {it.minStockThreshold} {it.primaryUnit}
                      </TableCell>
                      <TableCell className="text-right text-xs font-bold text-rose-700">
                        {it.shortage > 0 ? `${it.shortage} ${it.primaryUnit}` : "-"}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            it.stockStatus === "OUT_OF_STOCK"
                              ? "danger"
                              : it.stockStatus === "LOW_STOCK"
                                ? "warning"
                                : "success"
                          }
                          size="sm"
                        >
                          {it.stockStatus === "OUT_OF_STOCK"
                            ? "Out of Stock"
                            : it.stockStatus === "LOW_STOCK"
                              ? "Low Stock"
                              : "Healthy Stock"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Link href="/inventory">
                          <Button variant="outline" size="sm" className="h-7 text-xs">
                            View Product
                          </Button>
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 md:hidden">
              {filteredLowStock.map((it) => (
                <div key={it.productId} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{it.name}</p>
                      <p className="text-[11px] font-mono text-slate-500">{it.sku}</p>
                    </div>
                    <Badge
                      variant={
                        it.stockStatus === "OUT_OF_STOCK"
                          ? "danger"
                          : it.stockStatus === "LOW_STOCK"
                            ? "warning"
                            : "success"
                      }
                      size="sm"
                    >
                      {it.stockStatus === "OUT_OF_STOCK"
                        ? "Out of Stock"
                        : it.stockStatus === "LOW_STOCK"
                          ? "Low Stock"
                          : "Healthy"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200/70">
                    <span className="text-slate-600">
                      Qty: <strong>{it.currentStock}</strong> / Min {it.minStockThreshold} {it.primaryUnit}
                      {it.shortage > 0 ? ` (Short ${it.shortage})` : ""}
                    </span>
                    <Link href="/inventory" className="font-semibold text-[#176B3A] hover:underline shrink-0">
                      View &rarr;
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      {/* 4. Expiry Management (Retail + Warehouses) */}
      <Card id="sec-expiry" className="p-3.5 sm:p-4 bg-white border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-rose-600" />
              Expiry Management (Retail &amp; Warehouses)
            </h2>
            <p className="text-[11px] text-slate-500">
              Non-zero batches with recorded expiry dates, classified using Asia/Kolkata dates.
            </p>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
            {(
              [
                { key: "ALL", label: `All (${expiryBatches.length})` },
                { key: "EXPIRED", label: `Expired (${expiryCounts.expired.length})` },
                { key: "EXPIRING_7D", label: `≤ 7 Days (${expiryCounts.d7.length})` },
                { key: "EXPIRING_30D", label: `≤ 30 Days (${expiryCounts.d30.length})` },
                { key: "EXPIRING_60D", label: `≤ 60 Days (${expiryCounts.d60.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setExpiryTab(t.key)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  expiryTab === t.key
                    ? "bg-[#176B3A] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {visibleExpiryBatches.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">No batches in this expiry window.</p>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead>Batch #</TableHead>
                    <TableHead>Expiry Date</TableHead>
                    <TableHead className="text-right">Remaining Qty</TableHead>
                    <TableHead>Location</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleExpiryBatches.map((b) => (
                    <TableRow key={`${b.batchId}-${b.locationId}`} className="hover:bg-slate-50/70">
                      <TableCell className="text-xs font-semibold text-slate-900">{b.productName}</TableCell>
                      <TableCell className="text-xs font-mono text-slate-500">{b.sku}</TableCell>
                      <TableCell className="text-xs font-mono text-slate-700">{b.batchNumber}</TableCell>
                      <TableCell className="text-xs">
                        <Badge variant={b.expiryStatus === "EXPIRED" ? "danger" : b.expiryStatus === "VALID" ? "neutral" : "warning"} size="sm">
                          {new Date(b.expiryDate).toLocaleDateString("en-IN")}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right text-xs font-bold text-slate-900">
                        {b.availableQuantity} {b.unit}
                      </TableCell>
                      <TableCell className="text-xs">
                        <Badge variant={b.locationType === "RETAIL" ? "agri" : "info"} size="sm">
                          {b.locationType === "RETAIL" ? "Retail Inventory" : `Warehouse: ${b.locationName}`}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 md:hidden">
              {visibleExpiryBatches.map((b) => (
                <div key={`${b.batchId}-${b.locationId}`} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold text-slate-900 truncate">{b.productName}</span>
                    <Badge variant={b.expiryStatus === "EXPIRED" ? "danger" : b.expiryStatus === "VALID" ? "neutral" : "warning"} size="sm">
                      {new Date(b.expiryDate).toLocaleDateString("en-IN")}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    {b.sku} · Batch <span className="font-mono font-semibold">{b.batchNumber}</span> ·{" "}
                    <strong>{b.availableQuantity} {b.unit}</strong>
                  </p>
                  <p className="text-[11px] font-medium text-[#176B3A]">
                    {b.locationType === "RETAIL" ? "Retail Inventory" : `Warehouse: ${b.locationName}`}
                  </p>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      {/* 5. Stock Movement Analytics */}
      <Card id="sec-movements" className="p-3.5 sm:p-4 bg-white border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-[#176B3A]" />
              Stock Movement Analytics
            </h2>
            <p className="text-[11px] text-slate-500">
              Purchases/GRNs, sales, warehouse transfers, adjustments, and write-offs (Asia/Kolkata).
            </p>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
            {(
              [
                { key: "ALL", label: "All" },
                { key: "TODAY", label: "Today" },
                { key: "YESTERDAY", label: "Yesterday" },
                { key: "THIS_WEEK", label: "This Week" },
                { key: "THIS_MONTH", label: "This Month" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  if (opt.key === "ALL") {
                    setMovStartDate("");
                    setMovEndDate("");
                    setMovPeriod("ALL");
                  } else if (opt.key === "TODAY") {
                    const t = getKolkataTodayYmd();
                    setMovStartDate(t);
                    setMovEndDate(t);
                    setMovPeriod("TODAY");
                  } else if (opt.key === "YESTERDAY") {
                    const y = getKolkataYesterdayYmd();
                    setMovStartDate(y);
                    setMovEndDate(y);
                    setMovPeriod("YESTERDAY");
                  } else if (opt.key === "THIS_WEEK") {
                    const w = getKolkataThisWeekRangeYmd();
                    setMovStartDate(w.startDate);
                    setMovEndDate(w.endDate);
                    setMovPeriod("THIS_WEEK");
                  } else {
                    const m = getKolkataThisMonthRangeYmd();
                    setMovStartDate(m.startDate);
                    setMovEndDate(m.endDate);
                    setMovPeriod("THIS_MONTH");
                  }
                  setMovPage(1);
                }}
                className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  movPeriod === opt.key
                    ? "bg-[#176B3A] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setMovCustomOpen(true)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap inline-flex items-center gap-1 shrink-0 transition-colors ${
                movPeriod === "CUSTOM"
                  ? "bg-[#176B3A] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <Calendar className="w-3 h-3" />
              <span>Custom</span>
            </button>
          </div>
        </div>

        {/* Search & Movement Type Filters */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={movSearch}
              onChange={(e) => {
                setMovSearch(e.target.value);
                setMovPage(1);
              }}
              placeholder="Search product, SKU, or reference #..."
              className="pl-8 h-8 text-xs bg-slate-50"
            />
          </div>
          <select
            value={movType}
            onChange={(e) => {
              setMovType(e.target.value);
              setMovPage(1);
            }}
            aria-label="Filter by movement type"
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
          >
            <option value="ALL">All Movement Types</option>
            <option value="PURCHASE_INWARD">Purchase / GRN Inward</option>
            <option value="SALE_DEDUCTION">Sales Deduction</option>
            <option value="SALE_CANCELLATION_RESTORE">Sales Cancellation Restore</option>
            <option value="TRANSFER_OUT">Warehouse Transfer Dispatch</option>
            <option value="TRANSFER_IN">Warehouse Transfer Receipt</option>
            <option value="OPENING_STOCK">Opening Stock</option>
            <option value="DAMAGED_GOODS">Damage Write-off</option>
            <option value="EXPIRED_GOODS">Expired Write-off</option>
          </select>
        </div>

        {/* Unit-Separated Stock-In / Stock-Out Summary */}
        {movementTotalsByUnit.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {movementTotalsByUnit.map((u) => (
              <div
                key={u.unit}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs flex items-center gap-2"
              >
                <span className="font-bold text-slate-800">{u.unit}:</span>
                <span className="text-emerald-700 font-semibold">+{u.inQty} In</span>
                <span className="text-rose-700 font-semibold">-{u.outQty} Out</span>
              </div>
            ))}
          </div>
        )}

        {movementsError && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            {movementsError}
          </p>
        )}

        {movementsLoading ? (
          <p className="text-xs text-slate-500 py-2">Loading stock movements...</p>
        ) : paginatedMovements.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">No stock movements found for this selection.</p>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Quantity</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Destination</TableHead>
                    <TableHead>Reference</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedMovements.map((m) => {
                    const meta = formatMovementMeta(m.movementType, m.direction);
                    return (
                      <TableRow key={m.id} className="hover:bg-slate-50/70">
                        <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                          {new Date(m.date).toLocaleDateString("en-IN")}
                        </TableCell>
                        <TableCell className="text-xs font-semibold text-slate-900">{m.productName}</TableCell>
                        <TableCell>
                          <Badge variant={meta.variant} size="sm">
                            {meta.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right text-xs font-bold">
                          <span className={meta.isIn ? "text-emerald-700" : "text-rose-700"}>
                            {meta.isIn ? "+" : "-"}
                            {m.quantity} {m.unit}
                          </span>
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">{m.sourceLocationName || "-"}</TableCell>
                        <TableCell className="text-xs text-slate-600">{m.destinationLocationName || "-"}</TableCell>
                        <TableCell className="text-xs font-mono text-slate-500">{m.reference || "-"}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 md:hidden">
              {paginatedMovements.map((m) => {
                const meta = formatMovementMeta(m.movementType, m.direction);
                return (
                  <div key={m.id} className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant={meta.variant} size="sm">
                        {meta.label}
                      </Badge>
                      <span className="text-[11px] text-slate-500">
                        {new Date(m.date).toLocaleDateString("en-IN")}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 truncate">{m.productName}</span>
                      <span className={`font-bold shrink-0 ${meta.isIn ? "text-emerald-700" : "text-rose-700"}`}>
                        {meta.isIn ? "+" : "-"}
                        {m.quantity} {m.unit}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">
                      {m.sourceLocationName || "-"} &rarr; {m.destinationLocationName || "-"} · {m.reference || "-"}
                    </p>
                  </div>
                );
              })}
            </div>

            {movTotalPages > 1 && (
              <div className="flex items-center justify-between pt-1 text-xs text-slate-600">
                <span>
                  Page {movPage} of {movTotalPages} ({filteredMovements.length} movements)
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={movPage <= 1}
                    onClick={() => setMovPage((p) => Math.max(1, p - 1))}
                    className="h-7 text-xs"
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={movPage >= movTotalPages}
                    onClick={() => setMovPage((p) => Math.min(movTotalPages, p + 1))}
                    className="h-7 text-xs"
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      <DateRangeDialog
        open={movCustomOpen}
        onOpenChange={setMovCustomOpen}
        startDate={movStartDate}
        endDate={movEndDate}
        onApply={(fromYmd, toYmd) => {
          setMovStartDate(fromYmd);
          setMovEndDate(toYmd);
          setMovPeriod("CUSTOM");
          setMovPage(1);
        }}
        onClear={() => {
          setMovStartDate("");
          setMovEndDate("");
          setMovPeriod("ALL");
          setMovPage(1);
        }}
      />
    </div>
  );
}
