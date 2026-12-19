"use client";

import { useTheme } from "next-themes";
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { ThemeProvider } from "next-themes";
import styles from "./app-shell.module.css";

const palettes = ["Lavanda", "Azul grafite", "Cobre", "Vermelho cereja"];
const defaults = { palette: 1, collapsed: false, enableKeys: true };

function legacyTheme() {
  if (typeof window !== "undefined") {
    try {
      const theme = localStorage.getItem("theme");
      if (theme === "light" || theme === "dark") return theme;
    } catch { /* Storage may be blocked in private windows. */ }
  }
  return "system";
}

export function ShellTheme({ scope, children }: { scope: string; children: ReactNode }) {
  const [initialTheme] = useState(legacyTheme);
  return (
    <ThemeProvider attribute="class" storageKey={scope + ":theme"} defaultTheme={initialTheme} enableSystem>
      {children}
    </ThemeProvider>
  );
}

export function useShellPreferences(scope: string) {
  const [preferences, setPreferences] = useState(defaults);

  useLayoutEffect(() => {
    function restore() {
      try {
        const stored = JSON.parse(localStorage.getItem(scope) ?? "{}");
        const palette = stored?.palette;
        setPreferences({
          palette: Number.isInteger(palette) && palettes[palette] ? palette : defaults.palette,
          collapsed: stored?.collapsed === true,
          enableKeys: stored?.enableKeys !== false,
        });
      } catch { setPreferences(defaults); }
    }
    function synchronize(event: StorageEvent) {
      if (event.key === scope || event.key === null) restore();
    }
    restore();
    window.addEventListener("storage", synchronize);
    return () => window.removeEventListener("storage", synchronize);
  }, [scope]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.palette = String(preferences.palette);
    return () => { delete root.dataset.palette; };
  }, [preferences.palette]);

  function update(change: Partial<typeof defaults>) {
    const next = { ...preferences, ...change };
    setPreferences(next);
    try { localStorage.setItem(scope, JSON.stringify(next)); }
    catch { /* Keep the current tab usable without persistent storage. */ }
  }

  return { ...preferences, update };
}

export function PaletteChooser({ value, onSelect }: { value: number; onSelect: (value: number) => void }) {
  return (
    <div className={styles.palette} role="group" aria-label="Paleta de cores">
      {palettes.map((name, index) => (
        <button key={name} type="button" title={name} aria-label={name} aria-pressed={index === value}
          onClick={() => onSelect(index)}>
          <span aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}


export const AppearanceContext = createContext<ReturnType<typeof useShellPreferences> | null>(null);

export function AppearanceSettings() {
  const prefs = useContext(AppearanceContext);
  const { setTheme, theme } = useTheme();
  if (!prefs) return null;
  return <div className={styles.appearance}>
    <div>
      <div><strong>Paleta</strong><small>{palettes[prefs.palette]}</small></div>
      <PaletteChooser value={prefs.palette} onSelect={palette => prefs.update({ palette })} />
    </div>
    <div>
      <strong>Tema</strong>
      <div className={styles.themeOptions} role="group" aria-label="Tema do aplicativo">
        {Object.entries({light: "Claro", dark: "Escuro", system: "Sistema"}).map(([key, label]) =>
          <button type="button" key={key} aria-pressed={theme === key} onClick={() => setTheme(key)}>{label}</button>
        )}
      </div>
    </div>
    <label><input type="checkbox" checked={prefs.enableKeys} onChange={e => prefs.update({ enableKeys: e.target.checked })} /> Atalhos de teclado</label>
    <small>As preferências desta conta ficam salvas neste navegador.</small>
  </div>;
}
