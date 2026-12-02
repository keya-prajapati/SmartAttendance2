import { useCallback, useEffect, useState } from "react";

export const THEME_STORAGE_KEY = "theme";
const THEME_EVENT = "smartattendance:theme-change";

export function getInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch { /* storage can be unavailable */ }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(theme, { persist = true } = {}) {
  const next = theme === "dark" ? "dark" : "light";
  if (persist) {
    try { localStorage.setItem(THEME_STORAGE_KEY, next); } catch { /* storage can be unavailable */ }
  }
  document.documentElement.setAttribute("data-theme", next);
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: next }));
}

export function useTheme() {
  const [theme, setThemeState] = useState(getInitialTheme);

  useEffect(() => {
    applyTheme(theme, { persist: false });
    const onThemeChange = (event) => setThemeState(event.detail === "dark" ? "dark" : "light");
    const onStorage = (event) => {
      if (event.key === THEME_STORAGE_KEY && (event.newValue === "dark" || event.newValue === "light")) {
        setThemeState(event.newValue);
        document.documentElement.setAttribute("data-theme", event.newValue);
      }
    };
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    const onMediaChange = (event) => {
      try {
        if (localStorage.getItem(THEME_STORAGE_KEY) == null) {
          const next = event.matches ? "dark" : "light";
          setThemeState(next);
          document.documentElement.setAttribute("data-theme", next);
        }
      } catch { /* keep the current theme */ }
    };
    window.addEventListener(THEME_EVENT, onThemeChange);
    window.addEventListener("storage", onStorage);
    media?.addEventListener?.("change", onMediaChange);
    return () => {
      window.removeEventListener(THEME_EVENT, onThemeChange);
      window.removeEventListener("storage", onStorage);
      media?.removeEventListener?.("change", onMediaChange);
    };
  }, []);

  const setTheme = useCallback((next) => applyTheme(next), []);
  return [theme, setTheme];
}
