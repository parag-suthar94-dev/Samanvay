import type { CapacitorConfig } from "@capacitor/cli";

const appUrl = (
  process.env.SAMANVAY_APP_URL || "http://localhost:3000"
).replace(/\/+$/, "");

const isHttps = appUrl.startsWith("https://");

const config: CapacitorConfig = {
  appId: "in.samanvay.portal",
  appName: "Samanvay",
  webDir: "www",
  backgroundColor: "#0F1035",
  server: {
    url: appUrl,
    cleartext: !isHttps,
    androidScheme: isHttps ? "https" : "http",
  },
  android: {
    allowMixedContent: !isHttps,
    captureInput: true,
    webContentsDebuggingEnabled: !isHttps,
  },
  ios: {
    contentInset: "automatic",
    scrollEnabled: true,
    preferredContentMode: "mobile",
  },
  plugins: {
    StatusBar: {
      overlaysWebView: false,
      style: "DARK",
      backgroundColor: "#0F1035",
    },
  },
};

export default config;
