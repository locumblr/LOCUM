import { useEffect, useRef } from "react";

// Keeps a page's data fresh without a reload: runs `refresh` every `intervalMs`
// while the page is on screen, and straight away when the app comes back to the
// foreground (switching back to the tab, reopening the installed app) or the
// connection returns. Paused while the page is hidden.
//
// Polling rather than Supabase Realtime: Realtime sends whole rows to the
// browser, and open duties must not reveal which hospital posted them.
export default function useAutoRefresh(refresh, { intervalMs = 30000, enabled = true } = {}) {
  const latest = useRef(refresh);
  latest.current = refresh;

  useEffect(() => {
    if (!enabled) return undefined;
    let last = Date.now();
    const run = () => {
      if (document.visibilityState !== "visible") return;
      last = Date.now();
      latest.current();
    };
    // Coming back after a while: refresh now. Brief focus changes don't count.
    const onReturn = () => { if (Date.now() - last > 5000) run(); };

    const timer = setInterval(run, intervalMs);
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    window.addEventListener("online", run);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("online", run);
    };
  }, [intervalMs, enabled]);
}
