export type ClientPlatform =
  | "web"
  | "desktop-electron"
  | "desktop-tauri"
  | "mobile-ios"
  | "mobile-android";

export type UserOS =
  | "windows"
  | "macos"
  | "linux"
  | "android"
  | "ios"
  | "unknown";

interface NavigatorWithUAData extends Navigator {
  userAgentData?: {
    platform?: string;
    mobile?: boolean;
  };
}

interface RuntimeWindow extends Window {
  process?: {
    versions?: {
      electron?: string;
    };
  };
  __TAURI__?: unknown;
  __TAURI_INTERNALS__?: unknown;
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
  };
}

/**
 * Detects whether the app is running in a standard browser, a desktop wrapper
 * (Electron / Tauri), or a mobile wrapper (Capacitor iOS / Android).
 * Safe to call during SSR (returns "web" when `window` is unavailable).
 */
export function detectClientPlatform(): ClientPlatform {
  if (typeof window === "undefined") {
    return "web";
  }

  const win = window as RuntimeWindow;
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";

  // 1. Tauri desktop runtime
  if (win.__TAURI__ !== undefined || win.__TAURI_INTERNALS__ !== undefined) {
    return "desktop-tauri";
  }

  // 2. Electron desktop runtime
  if (
    Boolean(win.process?.versions?.electron) ||
    /\bElectron\/\d+/i.test(ua)
  ) {
    return "desktop-electron";
  }

  // 3. Capacitor mobile runtime
  const cap = win.Capacitor;
  if (cap) {
    const capPlatform = cap.getPlatform?.()?.toLowerCase();
    const isCapNative =
      typeof cap.isNativePlatform === "function"
        ? cap.isNativePlatform()
        : capPlatform === "ios" || capPlatform === "android";

    if (isCapNative) {
      if (capPlatform === "ios") return "mobile-ios";
      if (capPlatform === "android") return "mobile-android";
    }
  }

  // 4. Fallback for custom Capacitor/Ionic native webview schemes
  const protocol = window.location?.protocol || "";
  if (protocol === "capacitor:" || protocol === "ionic:") {
    return /Android/i.test(ua) ? "mobile-android" : "mobile-ios";
  }

  return "web";
}

/**
 * Returns true when running inside any native desktop or mobile shell.
 */
export function isNativeApp(platform?: ClientPlatform): boolean {
  return (platform ?? detectClientPlatform()) !== "web";
}

/**
 * Returns true when running inside the focused Desktop Check-In companion
 * (Electron or Tauri).
 */
export function isDesktopCompanionApp(platform?: ClientPlatform): boolean {
  const current = platform ?? detectClientPlatform();
  return current === "desktop-electron" || current === "desktop-tauri";
}

/**
 * Resolves the configured Samanvay origin in an SSR-safe manner.
 * Priority: NEXT_PUBLIC_APP_URL -> browser window.location.origin -> http://localhost:3000.
 */
export function getConfiguredAppOrigin(): string {
  const envOrigin = (process.env.NEXT_PUBLIC_APP_URL || "")
    .trim()
    .replace(/\/+$/, "");
  if (envOrigin) {
    return envOrigin;
  }

  if (typeof window !== "undefined") {
    const origin = window.location?.origin || "";
    if (origin && origin !== "null" && /^https?:\/\//i.test(origin)) {
      return origin.replace(/\/+$/, "");
    }
  }

  return "http://localhost:3000";
}

/**
 * Detects the user's operating system in an SSR-safe manner.
 * Uses `navigator.userAgentData?.platform` when available, falling back to
 * `navigator.userAgent` and `navigator.platform` (including iPadOS touch detection).
 * Returns "unknown" during SSR or when the OS cannot be determined.
 */
export function detectUserOS(): UserOS {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return "unknown";
  }

  const nav = navigator as NavigatorWithUAData;
  const uaDataPlatform = (nav.userAgentData?.platform || "").trim();
  const platform = (nav.platform || "").trim();
  const ua = (nav.userAgent || "").trim();
  const maxTouchPoints = typeof nav.maxTouchPoints === "number" ? nav.maxTouchPoints : 0;

  // Check Android first because Android user agents include "Linux"
  if (
    /android/i.test(uaDataPlatform) ||
    /android/i.test(platform) ||
    /android/i.test(ua)
  ) {
    return "android";
  }

  // Check explicit iOS devices (iPhone / iPad / iPod)
  if (
    /iphone|ipad|ipod|ios/i.test(uaDataPlatform) ||
    /iphone|ipad|ipod/i.test(platform) ||
    /iphone|ipad|ipod/i.test(ua)
  ) {
    return "ios";
  }

  // iPadOS 13+ reports MacIntel / macOS with multi-touch support
  if (
    (/macintel/i.test(platform) || /^mac/i.test(uaDataPlatform)) &&
    maxTouchPoints > 1
  ) {
    return "ios";
  }

  // Windows
  if (
    /win/i.test(uaDataPlatform) ||
    /win/i.test(platform) ||
    /windows/i.test(ua)
  ) {
    return "windows";
  }

  // macOS
  if (
    /mac/i.test(uaDataPlatform) ||
    /mac/i.test(platform) ||
    /macintosh|mac os x/i.test(ua)
  ) {
    return "macos";
  }

  // Linux (including ChromeOS / X11)
  if (
    /linux|cros/i.test(uaDataPlatform) ||
    /linux|x11/i.test(platform) ||
    /linux/i.test(ua)
  ) {
    return "linux";
  }

  return "unknown";
}

/**
 * Returns a human-readable display label for a detected UserOS.
 */
export function getUserOSLabel(os: UserOS): string {
  switch (os) {
    case "windows":
      return "Windows";
    case "macos":
      return "macOS";
    case "linux":
      return "Linux";
    case "android":
      return "Android";
    case "ios":
      return "iOS";
    default:
      return "Your Device";
  }
}
