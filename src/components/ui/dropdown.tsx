"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";

export interface DropdownItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  destructive?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

export interface DropdownProps {
  trigger: React.ReactNode;
  items: (DropdownItem | "divider")[];
  align?: "left" | "right";
  className?: string;
}

interface MenuPosition {
  top: number;
  left: number;
  placeAbove: boolean;
}

export function Dropdown({
  trigger,
  items,
  align = "right",
  className,
}: DropdownProps) {
  const [open, setOpen] = React.useState(false);
  const [mounted, setMounted] = React.useState(false);
  const [position, setPosition] = React.useState<MenuPosition>({
    top: 0,
    left: 0,
    placeAbove: false,
  });

  const containerRef = React.useRef<HTMLDivElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const updatePosition = React.useCallback(() => {
    const triggerEl = containerRef.current;
    if (!triggerEl) return;

    const rect = triggerEl.getBoundingClientRect();
    const menuWidth = 224; // w-56
    const estimatedMenuHeight = Math.min(items.length * 38 + 16, 320);
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 8;

    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const placeAbove = spaceBelow < estimatedMenuHeight && spaceAbove > spaceBelow;

    const rawLeft = align === "right" ? rect.right - menuWidth : rect.left;
    const clampedLeft = Math.max(margin, Math.min(rawLeft, viewportW - menuWidth - margin));
    const top = placeAbove ? rect.top - 6 : rect.bottom + 6;

    setPosition({
      top,
      left: clampedLeft,
      placeAbove,
    });
  }, [align, items.length]);

  React.useEffect(() => {
    if (!open) return;

    updatePosition();

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };

    const handleScrollOrResize = () => {
      updatePosition();
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [open, updatePosition]);

  const menuContent = (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={menuRef}
          initial={{ opacity: 0, scale: 0.95, y: position.placeAbove ? 4 : -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: position.placeAbove ? 4 : -4 }}
          transition={{ duration: 0.12, ease: "easeOut" }}
          style={{
            position: "fixed",
            top: position.top,
            left: position.left,
            transform: position.placeAbove ? "translateY(-100%)" : undefined,
          }}
          className={cn(
            "z-[70] w-56 rounded-xl border border-slate-200/90 bg-white py-1.5 shadow-xl focus:outline-none",
            className
          )}
        >
          {items.map((item, idx) => {
            if (item === "divider") {
              return (
                <div
                  key={`div-${idx}`}
                  className="my-1 border-t border-slate-100"
                />
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                disabled={item.disabled}
                onClick={() => {
                  if (!item.disabled && item.onClick) {
                    item.onClick();
                  }
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center justify-between px-3.5 py-2 text-xs font-medium transition-colors hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed",
                  item.destructive
                    ? "text-rose-600 hover:bg-rose-50"
                    : "text-slate-700 hover:text-slate-900"
                )}
              >
                <div className="flex items-center gap-2">
                  {item.icon && (
                    <span
                      className={cn(
                        "shrink-0",
                        item.destructive ? "text-rose-500" : "text-slate-400"
                      )}
                    >
                      {item.icon}
                    </span>
                  )}
                  <span>{item.label}</span>
                </div>
                {item.badge}
              </button>
            );
          })}
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <div onClick={() => setOpen((prev) => !prev)} className="cursor-pointer">
        {trigger}
      </div>
      {mounted ? createPortal(menuContent, document.body) : null}
    </div>
  );
}
