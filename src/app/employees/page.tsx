"use client";

import * as React from "react";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Users, ShieldCheck } from "lucide-react";
import { EmployeesManager } from "@/components/settings/employees-manager";
import { RolesAndPermissionsPanel } from "@/components/settings/roles-units-panels";

function EmployeesPageContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams?.get("tab") === "roles" ? "roles" : "employees";
  const [activeTab, setActiveTab] = React.useState<"employees" | "roles">(initialTab);

  React.useEffect(() => {
    setActiveTab(searchParams?.get("tab") === "roles" ? "roles" : "employees");
  }, [searchParams]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("employees")}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
            activeTab === "employees"
              ? "bg-[#176B3A] text-white"
              : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
          }`}
        >
          <Users className="h-4 w-4" />
          <span>Employee Management</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("roles")}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
            activeTab === "roles"
              ? "bg-[#176B3A] text-white"
              : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Roles &amp; Access Management</span>
        </button>
      </div>

      {activeTab === "employees" ? <EmployeesManager /> : <RolesAndPermissionsPanel />}
    </div>
  );
}

export default function EmployeesPage() {
  return (
    <Suspense fallback={<EmployeesManager />}>
      <EmployeesPageContent />
    </Suspense>
  );
}
