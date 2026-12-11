"use client";

import * as React from "react";
import { Download, Share, PlusSquare, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    nav.standalone === true
  );
}

function detectIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  const isIosDevice =
    /iPhone|iPad|iPod/i.test(ua) ||
    (window.navigator.platform === "MacIntel" &&
      window.navigator.maxTouchPoints > 1);
  if (!isIosDevice) return false;
  const isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
  const isSafari = /Safari/i.test(ua);
  return isSafari && !isOtherBrowser;
}

// Module-level store so beforeinstallprompt is never missed on /login or before TopNav mounts
let listenersInitialized = false;
let deferredPromptStore: BeforeInstallPromptEvent | null = null;
let installedStore = false;
const subscribers = new Set<() => void>();

function notifySubscribers() {
  subscribers.forEach((cb) => cb());
}

export function initPwaInstallListeners(): void {
  if (typeof window === "undefined" || listenersInitialized) return;
  listenersInitialized = true;

  installedStore = isStandaloneMode();

  const mediaQuery = window.matchMedia("(display-mode: standalone)");
  const handleDisplayModeChange = (e: MediaQueryListEvent) => {
    if (e.matches) {
      installedStore = true;
      deferredPromptStore = null;
      notifySubscribers();
    }
  };

  const handleBeforeInstallPrompt = (e: Event) => {
    e.preventDefault();
    deferredPromptStore = e as BeforeInstallPromptEvent;
    notifySubscribers();
  };

  const handleAppInstalled = () => {
    installedStore = true;
    deferredPromptStore = null;
    notifySubscribers();
  };

  mediaQuery.addEventListener("change", handleDisplayModeChange);
  window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
  window.addEventListener("appinstalled", handleAppInstalled);
}

export function PwaInstallButton() {
  const [deferredPrompt, setDeferredPrompt] =
    React.useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = React.useState(false);
  const [isIosSafari, setIsIosSafari] = React.useState(false);
  const [iosDialogOpen, setIosDialogOpen] = React.useState(false);
  const [installing, setInstalling] = React.useState(false);

  React.useEffect(() => {
    initPwaInstallListeners();

    const syncFromStore = () => {
      const standalone = installedStore || isStandaloneMode();
      setIsInstalled(standalone);
      setDeferredPrompt(standalone ? null : deferredPromptStore);
      if (standalone) {
        setIosDialogOpen(false);
      }
    };

    syncFromStore();
    setIsIosSafari(detectIosSafari());
    subscribers.add(syncFromStore);

    return () => {
      subscribers.delete(syncFromStore);
    };
  }, []);

  if (isInstalled) {
    return null;
  }

  if (!deferredPrompt && !isIosSafari) {
    return null;
  }

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      setInstalling(true);
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === "accepted") {
          installedStore = true;
        }
        deferredPromptStore = null;
        notifySubscribers();
      } finally {
        setInstalling(false);
      }
      return;
    }

    if (isIosSafari) {
      setIosDialogOpen(true);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleInstallClick}
        loading={installing}
        leftIcon={<Download className="h-4 w-4 text-[#176B3A]" />}
        className="border-emerald-200 bg-emerald-50/70 text-[#176B3A] hover:bg-emerald-100/80"
        title="Install KASI Agri app"
      >
        <span className="hidden sm:inline">Install App</span>
        <span className="sm:hidden">Install</span>
      </Button>

      <Dialog
        open={iosDialogOpen}
        onOpenChange={setIosDialogOpen}
        title="Install KASI Agri on iPhone / iPad"
        description="Add KASI Agri Agencies to your Home Screen for quick full-screen access."
        maxWidth="sm"
      >
        <div className="space-y-4 text-sm text-slate-700">
          <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 p-3 flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#176B3A] text-white">
              <Smartphone className="h-5 w-5" />
            </div>
            <div className="text-xs text-slate-600">
              Safari on iOS installs web apps through the{" "}
              <span className="font-semibold text-slate-900">
                Add to Home Screen
              </span>{" "}
              menu.
            </div>
          </div>

          <ol className="space-y-3 text-xs sm:text-sm">
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-[#176B3A]">
                1
              </span>
              <span className="flex-1">
                Tap the{" "}
                <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                  Share <Share className="h-3.5 w-3.5 text-[#176B3A]" />
                </span>{" "}
                button in Safari&apos;s toolbar.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-[#176B3A]">
                2
              </span>
              <span className="flex-1">
                Scroll down and tap{" "}
                <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                  Add to Home Screen{" "}
                  <PlusSquare className="h-3.5 w-3.5 text-[#176B3A]" />
                </span>
                .
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-[#176B3A]">
                3
              </span>
              <span className="flex-1">
                Tap <span className="font-semibold text-slate-900">Add</span> in
                the top-right corner to install{" "}
                <span className="font-semibold text-[#176B3A]">KASI Agri</span>.
              </span>
            </li>
          </ol>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setIosDialogOpen(false)}
            >
              Got it
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
