import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";

// Behaviour that only applies inside the LOCUM Android/iOS app (the app loads
// the live site, so this file ships to browsers too and does nothing there).
if (Capacitor.isNativePlatform()) {
  document.documentElement.classList.add("native-app");
  StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  StatusBar.setBackgroundColor({ color: "#FAF9F7" }).catch(() => {});

  // Android back button: go back a page, or leave the app from the first page.
  App.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else App.exitApp();
  });
}
