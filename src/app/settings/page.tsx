"use client";

import * as React from "react";
import { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  Store,
  MapPin,
  FileText,
  Package,
  Sliders,
  Clock,
  Save,
  Upload,
  Trash2,
  ShieldCheck,
  Wrench,
  Tag,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { UnitsSettingsPanel } from "@/components/settings/roles-units-panels";
import { RentalEquipmentManager } from "@/components/settings/rental-equipment-manager";
import { CategoryManager } from "@/components/settings/category-manager";
import type {
  ISettings,
  IBusinessProfile,
  IApplicationPreferences,
  IBusinessHours,
  WorkingDay,
} from "@/types/settings";
import {
  GSTIN_REGEX,
  PINCODE_REGEX,
  PHONE_REGEX,
  TIME_REGEX,
} from "@/validations/settings";

type SettingsSection =
  | "profile"
  | "tax"
  | "inventory"
  | "categories"
  | "preferences"
  | "hours"
  | "equipment";

const SETTINGS_SECTIONS: {
  key: SettingsSection;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    key: "profile",
    label: "Shop Profile",
    description: "Shop identity, logo, address, phone numbers, and contact details.",
    icon: Store,
  },
  {
    key: "tax",
    label: "Tax & Billing",
    description: "GSTIN registration details and financial year configuration.",
    icon: FileText,
  },
  {
    key: "inventory",
    label: "Inventory Settings",
    description: "Default low-stock threshold, units, and unit conversions.",
    icon: Package,
  },
  {
    key: "categories",
    label: "Product Categories",
    description: "Organize products into categories for billing and inventory.",
    icon: Tag,
  },
  {
    key: "preferences",
    label: "Preferences",
    description: "Currency, number formatting, date format, and timezone.",
    icon: Sliders,
  },
  {
    key: "hours",
    label: "Business Hours",
    description: "Working days, counter opening/closing times, and status.",
    icon: Clock,
  },
  {
    key: "equipment",
    label: "Rental Equipment",
    description: "Register and manage sprayers, drones, and tools available for rental.",
    icon: Wrench,
  },
];

const ALL_WORKING_DAYS: { key: WorkingDay; label: string; short: string }[] = [
  { key: "MONDAY", label: "Monday", short: "Mon" },
  { key: "TUESDAY", label: "Tuesday", short: "Tue" },
  { key: "WEDNESDAY", label: "Wednesday", short: "Wed" },
  { key: "THURSDAY", label: "Thursday", short: "Thu" },
  { key: "FRIDAY", label: "Friday", short: "Fri" },
  { key: "SATURDAY", label: "Saturday", short: "Sat" },
  { key: "SUNDAY", label: "Sunday", short: "Sun" },
];

function SettingsContent() {
  const searchParams = useSearchParams();
  const toast = useToast();
  const rawTab = searchParams?.get("tab");
  const initialSection: SettingsSection =
    rawTab === "units"
      ? "inventory"
      : rawTab === "contact"
        ? "profile"
        : rawTab && SETTINGS_SECTIONS.some((s) => s.key === rawTab)
          ? (rawTab as SettingsSection)
          : "profile";

  const [activeSection, setActiveSection] = useState<SettingsSection>(initialSection);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isDirty, setIsDirty] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [profile, setProfile] = useState<IBusinessProfile>({
    shopName: "KASI Agri Agencies",
    proprietorName: "R. Balamurugan",
    phone: "9876543210",
    alternatePhone: "",
    email: "kasiagri@gmail.com",
    address: {
      street: "Main Road",
      villageTown: "Thiruvarur",
      district: "Thiruvarur",
      state: "Tamil Nadu",
      pincode: "610001",
    },
    gstin: "",
    logoUrl: "",
    description: "",
  });

  const [preferences, setPreferences] = useState<IApplicationPreferences>({
    currency: "INR",
    currencySymbol: "₹",
    numberFormat: "en-IN",
    dateFormat: "DD/MM/YYYY",
    timezone: "Asia/Kolkata",
    financialYearStartMonth: 4,
    defaultLowStockThreshold: 10,
  });

  const [businessHours, setBusinessHours] = useState<IBusinessHours>({
    openingTime: "08:30",
    closingTime: "20:30",
    workingDays: [
      "MONDAY",
      "TUESDAY",
      "WEDNESDAY",
      "THURSDAY",
      "FRIDAY",
      "SATURDAY",
    ],
    isShopOpen: true,
  });

  useEffect(() => {
    let ignore = false;
    fetch("/api/settings", { credentials: "same-origin" })
      .then((res) => res.json())
      .then((data) => {
        if (!ignore && data.success && data.data?.settings) {
          const s: ISettings = data.data.settings;
          setProfile(s.businessProfile);
          setPreferences(s.preferences);
          setBusinessHours(s.businessHours);
        } else if (!ignore && !data.success) {
          toast.error(data.error || data.message || "Failed to load shop settings.");
        }
      })
      .catch(() => {
        if (!ignore) toast.error("Failed to load settings. Please check your connection.");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [toast]);

  const validateSection = (): boolean => {
    const errors: Record<string, string> = {};

    if (activeSection === "profile") {
      if (!profile.shopName.trim() || profile.shopName.trim().length < 2) {
        errors.shopName = "Business name must be at least 2 characters.";
      }
      if (!profile.proprietorName.trim() || profile.proprietorName.trim().length < 2) {
        errors.proprietorName = "Proprietor name must be at least 2 characters.";
      }
      if (!PHONE_REGEX.test(profile.phone)) {
        errors.phone = "Primary phone must be a valid 10-digit Indian mobile number.";
      }
      if (profile.alternatePhone && !PHONE_REGEX.test(profile.alternatePhone)) {
        errors.alternatePhone = "Alternate phone must be a valid 10-digit Indian mobile number.";
      }
      if (profile.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)) {
        errors.email = "Please enter a valid email address.";
      }
      if (!profile.address.villageTown.trim()) {
        errors.villageTown = "Village/Town is required.";
      }
      if (!profile.address.district.trim()) {
        errors.district = "District is required.";
      }
      if (!profile.address.state.trim()) {
        errors.state = "State is required.";
      }
      if (!PINCODE_REGEX.test(profile.address.pincode)) {
        errors.pincode = "PIN code must be a valid 6-digit Indian postal code.";
      }
    }

    if (activeSection === "tax") {
      if (profile.gstin && !GSTIN_REGEX.test(profile.gstin)) {
        errors.gstin = "GSTIN must be a valid 15-character Indian GST format (e.g. 33AAAAA0000A1Z5).";
      }
      if (preferences.financialYearStartMonth < 1 || preferences.financialYearStartMonth > 12) {
        errors.financialYearStartMonth = "Financial year start month must be between 1 and 12.";
      }
    }

    if (activeSection === "inventory") {
      if (preferences.defaultLowStockThreshold < 0) {
        errors.defaultLowStockThreshold = "Low-stock threshold cannot be negative.";
      }
    }

    if (activeSection === "hours") {
      if (businessHours.openingTime && !TIME_REGEX.test(businessHours.openingTime)) {
        errors.openingTime = "Opening time must be in HH:mm 24-hour format.";
      }
      if (businessHours.closingTime && !TIME_REGEX.test(businessHours.closingTime)) {
        errors.closingTime = "Closing time must be in HH:mm 24-hour format.";
      }
      if (!businessHours.workingDays || businessHours.workingDays.length === 0) {
        errors.workingDays = "Please select at least one working day.";
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSave = async () => {
    if (!validateSection()) {
      toast.error("Please fix the highlighted fields before saving.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          businessProfile: profile,
          preferences,
          businessHours,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || data.message || "Failed to update settings");
      }
      setIsDirty(false);
      toast.success("Settings saved successfully.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Invalid file type. Please upload PNG, JPEG, WEBP, or SVG.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Logo file size must be less than 2MB.");
      return;
    }

    setUploadingLogo(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/settings/logo", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to upload logo");
      }
      setProfile((prev) => ({ ...prev, logoUrl: data.data.logoUrl }));
      toast.success("Shop logo uploaded.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload logo");
    } finally {
      setUploadingLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemoveLogo = async () => {
    setUploadingLogo(true);
    try {
      const res = await fetch("/api/settings/logo", {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to remove logo");
      }
      setProfile((prev) => ({ ...prev, logoUrl: "" }));
      toast.success("Shop logo removed.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove logo");
    } finally {
      setUploadingLogo(false);
    }
  };

  const toggleWorkingDay = (day: WorkingDay) => {
    setIsDirty(true);
    setBusinessHours((prev) => {
      const exists = prev.workingDays.includes(day);
      const next = exists
        ? prev.workingDays.filter((d) => d !== day)
        : [...prev.workingDays, day];
      return { ...prev, workingDays: next };
    });
  };

  const currentMeta = SETTINGS_SECTIONS.find((s) => s.key === activeSection)!;

  return (
    <div className="min-w-0 w-full max-w-full space-y-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      {/* Compact Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Shop Settings
            </h1>
            {isDirty && (
              <Badge variant="warning" size="sm">
                Unsaved Changes
              </Badge>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Manage shop profile, tax registration, inventory defaults, preferences, and operating hours.
          </p>
        </div>
        {activeSection !== "equipment" && activeSection !== "categories" && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            loading={saving}
            disabled={loading}
            onClick={handleSave}
            leftIcon={<Save className="h-4 w-4" />}
            className="bg-[#176B3A] hover:bg-[#12552e] text-white w-full sm:w-auto justify-center shrink-0"
          >
            Save Changes
          </Button>
        )}
      </div>

      {/* Mobile Section Selector (< 768px) */}
      <div className="md:hidden">
        <label htmlFor="mobile-settings-section" className="block text-xs font-semibold text-slate-700 mb-1">
          Settings Section
        </label>
        <select
          id="mobile-settings-section"
          value={activeSection}
          onChange={(e) => {
            setFieldErrors({});
            setActiveSection(e.target.value as SettingsSection);
          }}
          className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-[#176B3A] focus:outline-none"
        >
          {SETTINGS_SECTIONS.map((sec) => (
            <option key={sec.key} value={sec.key}>
              {sec.label}
            </option>
          ))}
        </select>
      </div>

      {/* Desktop & Tablet Compact Horizontal Navigation (768px+) */}
      <nav
        aria-label="Settings sections"
        className="hidden md:flex items-center gap-1 border-b border-slate-200 overflow-x-auto no-scrollbar"
      >
        {SETTINGS_SECTIONS.map((sec) => {
          const Icon = sec.icon;
          const active = activeSection === sec.key;
          return (
            <button
              key={sec.key}
              type="button"
              onClick={() => {
                setFieldErrors({});
                setActiveSection(sec.key);
              }}
              className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors shrink-0 ${
                active
                  ? "border-[#176B3A] text-[#176B3A]"
                  : "border-transparent text-slate-500 hover:text-slate-900"
              }`}
            >
              <Icon
                className={`h-3.5 w-3.5 shrink-0 ${
                  active ? "text-[#176B3A]" : "text-slate-400"
                }`}
              />
              <span>{sec.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Full-Width Content Area */}
      <div className="min-w-0 w-full">
        <Card className="border-slate-200 bg-white shadow-xs overflow-hidden">
          <CardContent className="p-4 sm:p-5 space-y-5">
            {/* Compact Section Subheader */}
            <div className="pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">
                {currentMeta.label}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {currentMeta.description}
              </p>
            </div>

            {loading ? (
              <div className="space-y-4">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : (
              <>
                {/* 1. SHOP PROFILE (Identity + Address & Contact) */}
                {activeSection === "profile" && (
                  <div className="space-y-5">
                    {/* A. Shop Identity */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 space-y-4">
                      <div className="border-b border-slate-200/80 pb-2">
                        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                            <Store className="h-4 w-4 text-[#176B3A]" />
                            Shop Identity
                          </h3>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Business logo, shop name, proprietor name, and tagline printed on bills.
                          </p>
                        </div>

                        <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2.5">
                          <label className="block text-xs font-semibold text-slate-700">
                            Shop Logo
                          </label>
                          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 overflow-hidden">
                              {profile.logoUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={profile.logoUrl}
                                  alt="Shop Logo"
                                  className="h-full w-full object-contain p-1"
                                />
                              ) : (
                                <Store className="h-8 w-8 text-slate-300" />
                              )}
                            </div>
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="file"
                                  ref={fileInputRef}
                                  onChange={handleLogoUpload}
                                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                                  className="hidden"
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => fileInputRef.current?.click()}
                                  disabled={uploadingLogo}
                                  className="gap-1.5 text-xs"
                                >
                                  <Upload className="h-3.5 w-3.5" />
                                  <span>{uploadingLogo ? "Uploading..." : "Upload Logo"}</span>
                                </Button>
                                {profile.logoUrl && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={handleRemoveLogo}
                                    disabled={uploadingLogo}
                                    className="gap-1 text-rose-600 hover:bg-rose-50 text-xs"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Remove</span>
                                  </Button>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-400">
                                PNG, JPEG, WEBP, or SVG up to 2MB.
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                              Business / Shop Name *
                            </label>
                            <Input
                              required
                              value={profile.shopName}
                              onChange={(e) => {
                                setIsDirty(true);
                                setProfile({ ...profile, shopName: e.target.value });
                              }}
                              placeholder="e.g. KASI Agri Agencies"
                              className="text-xs font-medium bg-white"
                            />
                            {fieldErrors.shopName && (
                              <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.shopName}</p>
                            )}
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                              Proprietor / Owner Name *
                            </label>
                            <Input
                              required
                              value={profile.proprietorName}
                              onChange={(e) => {
                                setIsDirty(true);
                                setProfile({ ...profile, proprietorName: e.target.value });
                              }}
                              placeholder="e.g. R. Balamurugan"
                              className="text-xs font-medium bg-white"
                            />
                            {fieldErrors.proprietorName && (
                              <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.proprietorName}</p>
                            )}
                          </div>

                          <div className="sm:col-span-2">
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                              Business Description
                            </label>
                            <textarea
                              rows={3}
                              value={profile.description || ""}
                              onChange={(e) => {
                                setIsDirty(true);
                                setProfile({ ...profile, description: e.target.value });
                              }}
                              placeholder="Brief description of agricultural products and services..."
                              className="w-full rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#176B3A] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>

                      {/* B. Address & Contact */}
                      <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 sm:p-5 space-y-4">
                        <div className="border-b border-slate-200/80 pb-2.5">
                          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                            <MapPin className="h-4 w-4 text-[#176B3A]" />
                            Address &amp; Contact
                          </h3>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Phone numbers, email address, and physical shop location.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                              Primary Phone *
                            </label>
                            <Input
                              required
                              maxLength={10}
                              value={profile.phone}
                              onChange={(e) => {
                                setIsDirty(true);
                                setProfile({ ...profile, phone: e.target.value.replace(/\D/g, "") });
                              }}
                              placeholder="10-digit mobile number"
                              className="text-xs font-mono bg-white"
                            />
                            {fieldErrors.phone && (
                              <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.phone}</p>
                            )}
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                              Alternate Phone (Optional)
                            </label>
                            <Input
                              maxLength={10}
                              value={profile.alternatePhone || ""}
                              onChange={(e) => {
                                setIsDirty(true);
                                setProfile({
                                  ...profile,
                                  alternatePhone: e.target.value.replace(/\D/g, ""),
                                });
                              }}
                              placeholder="Optional second phone"
                              className="text-xs font-mono bg-white"
                            />
                            {fieldErrors.alternatePhone && (
                              <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.alternatePhone}</p>
                            )}
                          </div>

                          <div className="sm:col-span-2">
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                              Email Address
                            </label>
                            <Input
                              type="email"
                              value={profile.email || ""}
                              onChange={(e) => {
                                setIsDirty(true);
                                setProfile({ ...profile, email: e.target.value });
                              }}
                              placeholder="shop@agriagencies.com"
                              className="text-xs bg-white"
                            />
                            {fieldErrors.email && (
                              <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.email}</p>
                            )}
                          </div>

                          <div className="sm:col-span-2">
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                              Street Address / Door No.
                            </label>
                            <Input
                              value={profile.address.street || ""}
                              onChange={(e) => {
                                setIsDirty(true);
                                setProfile({
                                  ...profile,
                                  address: { ...profile.address, street: e.target.value },
                                });
                              }}
                              placeholder="Street address"
                              className="text-xs bg-white"
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                              City / Village / Town *
                            </label>
                            <Input
                              required
                              value={profile.address.villageTown}
                              onChange={(e) => {
                                setIsDirty(true);
                                setProfile({
                                  ...profile,
                                  address: { ...profile.address, villageTown: e.target.value },
                                });
                              }}
                              className="text-xs bg-white"
                            />
                            {fieldErrors.villageTown && (
                              <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.villageTown}</p>
                            )}
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                              District *
                            </label>
                            <Input
                              required
                              value={profile.address.district}
                              onChange={(e) => {
                                setIsDirty(true);
                                setProfile({
                                  ...profile,
                                  address: { ...profile.address, district: e.target.value },
                                });
                              }}
                              className="text-xs bg-white"
                            />
                            {fieldErrors.district && (
                              <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.district}</p>
                            )}
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                              State *
                            </label>
                            <Input
                              required
                              value={profile.address.state}
                              onChange={(e) => {
                                setIsDirty(true);
                                setProfile({
                                  ...profile,
                                  address: { ...profile.address, state: e.target.value },
                                });
                              }}
                              className="text-xs bg-white"
                            />
                            {fieldErrors.state && (
                              <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.state}</p>
                            )}
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                              PIN Code *
                            </label>
                            <Input
                              required
                              maxLength={6}
                              value={profile.address.pincode}
                              onChange={(e) => {
                                setIsDirty(true);
                                setProfile({
                                  ...profile,
                                  address: {
                                    ...profile.address,
                                    pincode: e.target.value.replace(/\D/g, ""),
                                  },
                                });
                              }}
                              placeholder="6-digit PIN code"
                              className="text-xs font-mono bg-white"
                            />
                            {fieldErrors.pincode && (
                              <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.pincode}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 3. TAX & BILLING */}
                  {activeSection === "tax" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          GSTIN (Tax Registration)
                        </label>
                        <div className="relative">
                          <Input
                            maxLength={15}
                            value={profile.gstin || ""}
                            onChange={(e) => {
                              setIsDirty(true);
                              setProfile({
                                ...profile,
                                gstin: e.target.value.toUpperCase().trim(),
                              });
                            }}
                            placeholder="e.g. 33AAAAA0000A1Z5"
                            className="text-xs font-mono font-bold tracking-wider uppercase pr-32"
                          />
                          <div className="absolute right-2 top-2">
                            {profile.gstin ? (
                              GSTIN_REGEX.test(profile.gstin) ? (
                                <Badge variant="success" size="sm">Valid GSTIN</Badge>
                              ) : (
                                <Badge variant="danger" size="sm">Invalid Format</Badge>
                              )
                            ) : (
                              <Badge variant="neutral" size="sm">Unregistered</Badge>
                            )}
                          </div>
                        </div>
                        {fieldErrors.gstin && (
                          <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.gstin}</p>
                        )}
                      </div>

                      {profile.gstin && GSTIN_REGEX.test(profile.gstin) && (
                        <div className="sm:col-span-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs space-y-2">
                          <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                            <ShieldCheck className="h-4 w-4 text-[#176B3A]" />
                            Parsed GSTIN Details
                          </span>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                            <div>
                              <span className="text-slate-500 block">State Code:</span>
                              <strong className="font-mono text-slate-800">
                                {profile.gstin.slice(0, 2)}
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Business PAN:</span>
                              <strong className="font-mono text-slate-800">
                                {profile.gstin.slice(2, 12)}
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Entity &amp; Check:</span>
                              <strong className="font-mono text-slate-800">
                                {profile.gstin.slice(12)}
                              </strong>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Financial Year Start Month
                        </label>
                        <select
                          value={preferences.financialYearStartMonth}
                          onChange={(e) => {
                            setIsDirty(true);
                            setPreferences({
                              ...preferences,
                              financialYearStartMonth: parseInt(e.target.value, 10),
                            });
                          }}
                          className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 focus:border-[#176B3A] focus:outline-none"
                        >
                          <option value={4}>April (Indian Fiscal Year: Apr–Mar)</option>
                          <option value={1}>January (Calendar Year: Jan–Dec)</option>
                          <option value={7}>July</option>
                          <option value={10}>October</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {/* 4. INVENTORY SETTINGS */}
                  {activeSection === "inventory" && (
                    <div className="space-y-6">
                      <div className="max-w-sm">
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Default Low-Stock Threshold (Units / Bags) *
                        </label>
                        <Input
                          type="number"
                          min={0}
                          value={preferences.defaultLowStockThreshold}
                          onChange={(e) => {
                            setIsDirty(true);
                            setPreferences({
                              ...preferences,
                              defaultLowStockThreshold: Math.max(0, parseInt(e.target.value, 10) || 0),
                            });
                          }}
                          className="text-xs font-bold"
                        />
                        {fieldErrors.defaultLowStockThreshold && (
                          <p className="mt-1 text-[11px] text-rose-600">
                            {fieldErrors.defaultLowStockThreshold}
                          </p>
                        )}
                        <p className="mt-1 text-[11px] text-slate-400">
                          Products at or below this count trigger low-stock alerts.
                        </p>
                      </div>

                      <div className="pt-4 border-t border-slate-100">
                        <UnitsSettingsPanel />
                      </div>
                    </div>
                  )}

                  {/* 5. PREFERENCES */}
                  {activeSection === "preferences" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Currency
                        </label>
                        <Input
                          disabled
                          value={`${preferences.currencySymbol} (${preferences.currency})`}
                          className="text-xs font-bold bg-slate-50 text-slate-800"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Number Formatting
                        </label>
                        <select
                          value={preferences.numberFormat}
                          onChange={(e) => {
                            setIsDirty(true);
                            setPreferences({ ...preferences, numberFormat: e.target.value });
                          }}
                          className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 focus:border-[#176B3A] focus:outline-none"
                        >
                          <option value="en-IN">en-IN (Indian Lakhs &amp; Crores: ₹1,00,000.00)</option>
                          <option value="en-US">en-US (International: ₹100,000.00)</option>
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Date Format
                        </label>
                        <select
                          value={preferences.dateFormat}
                          onChange={(e) => {
                            setIsDirty(true);
                            setPreferences({
                              ...preferences,
                              dateFormat: e.target.value as any,
                            });
                          }}
                          className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 focus:border-[#176B3A] focus:outline-none font-mono"
                        >
                          <option value="DD/MM/YYYY">DD/MM/YYYY (Indian Standard)</option>
                          <option value="YYYY-MM-DD">YYYY-MM-DD (ISO Format)</option>
                          <option value="MM/DD/YYYY">MM/DD/YYYY (US Format)</option>
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Timezone
                        </label>
                        <Input
                          disabled
                          value={preferences.timezone}
                          className="text-xs bg-slate-50 font-mono text-slate-700"
                        />
                      </div>
                    </div>
                  )}

                  {/* 6. BUSINESS HOURS */}
                  {activeSection === "hours" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Opening Time
                        </label>
                        <Input
                          type="time"
                          value={businessHours.openingTime || "08:30"}
                          onChange={(e) => {
                            setIsDirty(true);
                            setBusinessHours({ ...businessHours, openingTime: e.target.value });
                          }}
                          className="text-xs font-mono"
                        />
                        {fieldErrors.openingTime && (
                          <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.openingTime}</p>
                        )}
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Closing Time
                        </label>
                        <Input
                          type="time"
                          value={businessHours.closingTime || "20:30"}
                          onChange={(e) => {
                            setIsDirty(true);
                            setBusinessHours({ ...businessHours, closingTime: e.target.value });
                          }}
                          className="text-xs font-mono"
                        />
                        {fieldErrors.closingTime && (
                          <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.closingTime}</p>
                        )}
                      </div>

                      <div className="sm:col-span-2 space-y-2">
                        <label className="block text-xs font-semibold text-slate-700">
                          Working Days *
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
                          {ALL_WORKING_DAYS.map((day) => {
                            const isChecked = businessHours.workingDays?.includes(day.key);
                            return (
                              <button
                                key={day.key}
                                type="button"
                                onClick={() => toggleWorkingDay(day.key)}
                                className={`flex flex-col items-center justify-center p-3 rounded-xl border text-xs font-semibold transition-all ${
                                  isChecked
                                    ? "border-[#176B3A] bg-emerald-50 text-[#176B3A]"
                                    : "border-slate-200 bg-white text-slate-400 hover:border-slate-300"
                                }`}
                              >
                                <span className="text-[11px] font-bold">{day.short}</span>
                                <span className="text-[9px] mt-0.5 uppercase">
                                  {isChecked ? "Open" : "Closed"}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        {fieldErrors.workingDays && (
                          <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.workingDays}</p>
                        )}
                      </div>

                      <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/60 p-4 flex items-center justify-between gap-4">
                        <div>
                          <span className="text-xs font-bold text-slate-800 block">
                            Counter Operational Status
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Indicates whether the retail counter is currently open for billing.
                          </span>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer shrink-0">
                          <input
                            type="checkbox"
                            checked={businessHours.isShopOpen ?? true}
                            onChange={(e) => {
                              setIsDirty(true);
                              setBusinessHours({
                                ...businessHours,
                                isShopOpen: e.target.checked,
                              });
                            }}
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#176B3A]"></div>
                        </label>
                      </div>
                    </div>
                  )}

                  {activeSection === "categories" && <CategoryManager />}

                  {activeSection === "equipment" && <RentalEquipmentManager />}

                  {/* Bottom Mobile Save Bar */}
                  {activeSection !== "equipment" && activeSection !== "categories" && (
                    <div className="pt-4 border-t border-slate-100 md:hidden">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        loading={saving}
                        onClick={handleSave}
                        leftIcon={<Save className="h-4 w-4" />}
                        className="w-full justify-center bg-[#176B3A] hover:bg-[#12552e] text-white"
                      >
                        Save Changes
                      </Button>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-6xl mx-auto p-6">
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
