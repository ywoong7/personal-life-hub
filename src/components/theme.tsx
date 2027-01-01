"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const storageKey = "lifehub:v1:theme";
const preference = "(prefers-color-scheme: dark)";
const colors = { light: "#f7f8f5", dark: "#121815" };
type Mode = "light" | "dark" | "system";

// Run in the head before the first paint, including on pages outside the app shell.
const initialize = `
  (() => {
    let mode;
    try { mode = localStorage.getItem("${storageKey}"); } catch {}
    const dark = mode === "dark" || (mode !== "light" && matchMedia("${preference}").matches);
    document.documentElement.classList.toggle("dark", dark);
    document.querySelector('meta[name="theme-color"]').content = dark ? "${colors.dark}" : "${colors.light}";
  })();
`;

export function ThemeHead() {
  return <>
    <meta name="theme-color" content={colors.light} suppressHydrationWarning/>
    <script dangerouslySetInnerHTML={{ __html: initialize }}/>
  </>;
}

function readMode(): Mode {
  try {
    const value = localStorage.getItem(storageKey);
    if (value === "light" || value === "dark") return value;
  } catch {}
  return "system";
}

const ThemeContext = createContext<{ mode: Mode; choose: (mode: Mode) => void } | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode | null>(null);

  useEffect(() => {
    setMode(readMode());
    function sync(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) setMode(readMode());
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  useEffect(() => {
    if (!mode) return;
    const media = matchMedia(preference);
    function apply() {
      const dark = mode === "dark" || (mode === "system" && media.matches);
      document.documentElement.classList.toggle("dark", dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? colors.dark : colors.light);
    }
    apply();
    if (mode !== "system") return;
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [mode]);

  function choose(value: Mode) {
    setMode(value);
    try { localStorage.setItem(storageKey, value); } catch {}
  }

  return <ThemeContext.Provider value={{ mode: mode ?? "system", choose }}>{children}</ThemeContext.Provider>;
}

export function ThemeSettings() {
  const theme = useContext(ThemeContext);
  if (!theme) return null;
  return <section className="card-panel space-y-4 p-5 sm:p-7">
    <h2 className="text-xl font-bold">화면 모드</h2>
    <div role="group" aria-label="화면 모드" className="grid grid-cols-3 gap-2">
      {([["light", "라이트"], ["dark", "다크"], ["system", "시스템"]] as const).map(([value, label]) =>
        <button key={value} type="button" aria-pressed={theme.mode === value} onClick={() => theme.choose(value)}
          className="secondary-button px-2 aria-pressed:border-action aria-pressed:bg-action aria-pressed:text-white">
          {label}
        </button>
      )}
    </div>
  </section>;
}
