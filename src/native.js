import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
import { PushNotifications } from "@capacitor/push-notifications";

// Behaviour that only applies inside the LOCUM Android/iOS app (the app loads
// the live site, so this file ships to browsers too and does nothing there).
if (Capacitor.isNativePlatform()) {
  document.documentElement.classList.add("native-app");
  StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  StatusBar.setBackgroundColor({ color: "#FAF9F7" }).catch(() => {});

  // Android: alerts go to a high-importance channel so they pop down as a
  // banner with sound. The id must match DUTY_CHANNEL in _shared/push.ts.
  if (Capacitor.getPlatform() === "android") {
    PushNotifications.createChannel({
      id: "duty_alerts", name: "Duty alerts",
      description: "New duties that match you, and when a hospital selects you",
      importance: 5, visibility: 1, vibration: true,
    }).catch(() => {});
  }

  // Android back button: go back a page, or leave the app from the first page.
  App.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else App.exitApp();
  });
}
