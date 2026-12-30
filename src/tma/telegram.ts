export interface TelegramWebAppBridge {
  ready?: () => void;
  expand?: () => void;
  HapticFeedback?: {
    impactOccurred?: (style: "light" | "medium" | "heavy") => void;
    notificationOccurred?: (type: "error" | "success" | "warning") => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppBridge;
    };
  }
}

export function initTelegramMiniApp(): boolean {
  if (typeof window === "undefined") return false;
  const webApp = window.Telegram?.WebApp;
  if (!webApp) return false;
  try {
    webApp.ready?.();
    webApp.expand?.();
    return true;
  } catch {
    return false;
  }
}

export function triggerHaptic(type: "success" | "light"): void {
  if (typeof window === "undefined") return;
  const haptic = window.Telegram?.WebApp?.HapticFeedback;
  if (!haptic) return;
  try {
    if (type === "success") haptic.notificationOccurred?.("success");
    else haptic.impactOccurred?.("light");
  } catch {
    // Ignore outside Telegram
  }
}
