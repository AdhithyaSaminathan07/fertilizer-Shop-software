"use client";

import * as React from "react";
import { ShieldCheck, Scale, CheckCircle2, ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { PERMISSION_GROUPS } from "@/types/auth";
import { PRODUCT_UNITS } from "@/lib/units";

export function RolesAndPermissionsPanel({
  onManageEmployees,
}: {
  onManageEmployees?: () => void;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-200">
        <div>
          <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#176B3A]" />
            Roles &amp; Permissions Matrix
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Role-based access control (RBAC) capabilities enforced across API routes and modules.
          </p>
        </div>
        {onManageEmployees && (
          <Button size="sm" variant="outline" onClick={onManageEmployees} className="gap-1.5 text-xs">
            Assign to Employees
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardContent className="p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">OWNER</span>
              <Badge variant="success" size="sm">Full Access</Badge>
            </div>
            <p className="text-xs text-slate-600">
              Unrestricted access to all catalog, warehouse, billing, farmer khata, finance, employee RBAC, and shop settings.
            </p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-slate-50/50">
          <CardContent className="p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">EMPLOYEE</span>
              <Badge variant="neutral" size="sm">Granular Scopes</Badge>
            </div>
            <p className="text-xs text-slate-600">
              Access is strictly governed by the permission scopes assigned to each staff account in Employee Management.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {PERMISSION_GROUPS.map((group) => (
          <Card key={group.name} className="border-slate-200 shadow-xs">
            <CardHeader className="p-3.5 border-b border-slate-100 bg-slate-50/60">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700">
                {group.name}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3.5 space-y-2">
              {group.permissions.map((perm) => (
                <div key={perm.key} className="flex items-start justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#176B3A] shrink-0" />
                      {perm.label}
                    </div>
                    <p className="text-[11px] text-slate-500 pl-5">{perm.description}</p>
                  </div>
                  <code className="text-[10px] font-mono bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded shrink-0">
                    {perm.key}
                  </code>
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function UnitsSettingsPanel() {
  const dimensions: Array<"MASS" | "VOLUME" | "COUNT"> = ["MASS", "VOLUME", "COUNT"];

  return (
    <div className="space-y-6">
      <div className="pb-2 border-b border-slate-200">
        <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <Scale className="h-5 w-5 text-[#176B3A]" />
          Units &amp; Conversion Settings
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Standard agricultural packaging units and dimensional compatibility rules used across Product Catalog, Opening Stock, and Billing.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {dimensions.map((dim) => {
          const units = PRODUCT_UNITS.filter((u) => u.dimension === dim);
          return (
            <Card key={dim} className="border-slate-200 shadow-xs">
              <CardHeader className="p-3.5 border-b border-slate-100 bg-slate-50/60">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {dim} Dimension
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3.5 space-y-2">
                {units.map((u) => (
                  <div
                    key={u.value}
                    className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-0"
                  >
                    <span className="font-medium text-slate-800">{u.label}</span>
                    <Badge variant="agri" size="sm" className="font-mono">
                      {u.value}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs text-emerald-900 space-y-1.5">
        <p className="font-bold">Conversion &amp; Validation Rules</p>
        <p>
          • Cross-dimensional conversions (e.g., Mass <code className="font-mono">KG</code> to Volume{" "}
          <code className="font-mono">L</code>) are strictly rejected to protect inventory accuracy.
        </p>
        <p>
          • Metric conversions (<code className="font-mono">1 KG = 1000 G</code>,{" "}
          <code className="font-mono">1 L = 1000 ML</code>) and product-specific packaging ratios (e.g.,{" "}
          <code className="font-mono">1 BAG = 50 KG</code>) are validated automatically during Opening Stock &amp; Catalog configuration.
        </p>
      </div>
    </div>
  );
}
