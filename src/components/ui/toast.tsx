"use client";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastType = "success" | "error" | "warning" | "info";

export const TOAST_DURATION_MS = 3000;

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  title?: string;
}

export interface ToastInput {
  type?: ToastType;
  message: string;
  title?: string;
}

export interface ToastFunction {
  (input: ToastInput): string;
  success: (message: string, title?: string) => string;
  error: (message: string, title?: string) => string;
  warning: (message: string, title?: string) => string;
  info: (message: string, title?: string) => string;
  dismiss: (id: string) => void;
  clearAll: () => void;
}

interface ToastContextValue {
  toasts: ToastItem[];
  toast: ToastFunction;
  dismiss: (id: string) => void;
}

const ToastContext = React.createContext<ToastContextValue | null>(null);

const TOAST_STYLES: Record<
  ToastType,
  {
    container: string;
    iconWrapper: string;
    icon: React.ComponentType<{ className?: string }>;
    titleColor: string;
  }
> = {
  success: {
    container: "border-emerald-200 border-l-4 border-l-emerald-600 bg-white",
    iconWrapper: "bg-emerald-50 text-emerald-600",
    icon: CheckCircle2,
    titleColor: "text-emerald-900",
  },
  error: {
    container: "border-rose-200 border-l-4 border-l-rose-600 bg-white",
    iconWrapper: "bg-rose-50 text-rose-600",
    icon: AlertCircle,
    titleColor: "text-rose-900",
  },
  warning: {
    container: "border-amber-200 border-l-4 border-l-amber-500 bg-white",
    iconWrapper: "bg-amber-50 text-amber-600",
    icon: AlertTriangle,
    titleColor: "text-amber-900",
  },
  info: {
    container: "border-sky-200 border-l-4 border-l-sky-600 bg-white",
    iconWrapper: "bg-sky-50 text-sky-600",
    icon: Info,
    titleColor: "text-sky-900",
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const timersRef = React.useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const clearTimer = React.useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing) {
      clearTimeout(existing);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = React.useCallback(
    (id: string) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    },
    [clearTimer]
  );

  const clearAll = React.useCallback(() => {
    timersRef.current.forEach((timer) => clearTimeout(timer));
    timersRef.current.clear();
    setToasts([]);
  }, []);

  const scheduleDismiss = React.useCallback(
    (id: string) => {
      clearTimer(id);
      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, TOAST_DURATION_MS);
      timersRef.current.set(id, timer);
    },
    [clearTimer]
  );

  const addToast = React.useCallback(
    ({ type = "info", message, title }: ToastInput): string => {
      const normalizedMsg = message.trim();
      if (!normalizedMsg) return "";

      let resolvedId = "";

      setToasts((prev) => {
        const duplicate = prev.find(
          (item) => item.type === type && item.message === normalizedMsg
        );
        if (duplicate) {
          resolvedId = duplicate.id;
          return prev;
        }

        const id =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        resolvedId = id;
        return [...prev, { id, type, message: normalizedMsg, title }];
      });

      if (resolvedId) {
        scheduleDismiss(resolvedId);
      }

      return resolvedId;
    },
    [scheduleDismiss]
  );

  React.useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const toast = React.useMemo<ToastFunction>(() => {
    const fn = ((input: ToastInput) => addToast(input)) as ToastFunction;
    fn.success = (message: string, title?: string) =>
      addToast({ type: "success", message, title });
    fn.error = (message: string, title?: string) =>
      addToast({ type: "error", message, title });
    fn.warning = (message: string, title?: string) =>
      addToast({ type: "warning", message, title });
    fn.info = (message: string, title?: string) =>
      addToast({ type: "info", message, title });
    fn.dismiss = dismiss;
    fn.clearAll = clearAll;
    return fn;
  }, [addToast, dismiss, clearAll]);

  const value = React.useMemo(
    () => ({ toasts, toast, dismiss }),
    [toasts, toast, dismiss]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed z-[100] top-[max(0.75rem,env(safe-area-inset-top))] left-3 right-3 sm:top-4 sm:right-4 sm:left-auto sm:w-96 flex flex-col gap-2.5"
      >
        <AnimatePresence initial={false}>
          {toasts.map((item) => {
            const style = TOAST_STYLES[item.type];
            const Icon = style.icon;
            return (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: -12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.96 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
                role="status"
                className={cn(
                  "pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-lg shadow-slate-900/10",
                  style.container
                )}
              >
                <div
                  className={cn(
                    "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                    style.iconWrapper
                  )}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1 text-xs sm:text-sm">
                  {item.title && (
                    <p className={cn("font-semibold leading-tight mb-0.5", style.titleColor)}>
                      {item.title}
                    </p>
                  )}
                  <p className="text-slate-700 leading-snug break-words">{item.message}</p>
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  aria-label="Dismiss notification"
                  className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastFunction {
  const ctx = React.useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx.toast;
}

