"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { PROJECT_ROUTES } from "@/app/components/projects/project-routes";
import {
  THEME_MEDIA_QUERY,
  THEME_MOBILE_QUERY,
  THEME_STORAGE_KEY,
  type ThemePreference,
} from "@/lib/theme";

type ThemeContextValue = {
  darkMode: boolean;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function applyDocumentTheme(isDark: boolean) {
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.style.colorScheme = isDark ? "dark" : "light";
}

function readStoredThemePreference(): ThemePreference {
  if (typeof window === "undefined") {
    return "system";
  }

  try {
    const storedPreference = window.localStorage.getItem(THEME_STORAGE_KEY);
    return storedPreference === "light" || storedPreference === "dark"
      ? storedPreference
      : "system";
  } catch {
    return "system";
  }
}

function resolveDarkMode(preference: ThemePreference) {
  if (preference === "system") {
    return window.matchMedia(THEME_MEDIA_QUERY).matches;
  }

  return preference === "dark";
}

function getInitialThemeState() {
  return {
    // Keep the first client render aligned with the server render.
    // The mounted effect reconciles to the persisted/system theme immediately
    // after hydration, while the inline script already sets the document class.
    darkMode: false,
    preference:
      typeof window === "undefined"
        ? ("system" as ThemePreference)
        : readStoredThemePreference(),
  };
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const isWriteUp = usePathname().startsWith(`${PROJECT_ROUTES.writeUps}/`);
  const [{ darkMode, preference }, setThemeState] =
    useState(getInitialThemeState);

  useEffect(() => {
    const mediaQuery = window.matchMedia(THEME_MEDIA_QUERY);
    const mobileQuery = window.matchMedia(THEME_MOBILE_QUERY);

    const syncTheme = () => {
      const nextDarkMode = mobileQuery.matches
        ? mediaQuery.matches
        : resolveDarkMode(preference);
      applyDocumentTheme(nextDarkMode);
      setThemeState((current) =>
        current.darkMode === nextDarkMode
          ? current
          : {
              darkMode: nextDarkMode,
              preference: current.preference,
            },
      );
    };

    syncTheme();

    mediaQuery.addEventListener("change", syncTheme);
    mobileQuery.addEventListener("change", syncTheme);

    return () => {
      mediaQuery.removeEventListener("change", syncTheme);
      mobileQuery.removeEventListener("change", syncTheme);
    };
  }, [preference, isWriteUp]);

  useEffect(() => {
    try {
      if (preference === "system") {
        window.localStorage.removeItem(THEME_STORAGE_KEY);
        return;
      }

      window.localStorage.setItem(THEME_STORAGE_KEY, preference);
    } catch {
      return;
    }
  }, [preference]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      darkMode,
      toggleTheme: () => {
        const mobile = window.matchMedia(THEME_MOBILE_QUERY).matches;
        if (mobile && !isWriteUp) return;

        const nextDarkMode = !darkMode;
        applyDocumentTheme(nextDarkMode);
        // Mobile reading overrides end at the next sync; keep the desktop preference.
        setThemeState((current) => ({
          darkMode: nextDarkMode,
          preference: mobile
            ? current.preference
            : nextDarkMode
              ? "dark"
              : "light",
        }));
      },
    }),
    [darkMode, isWriteUp],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const value = useContext(ThemeContext);

  if (!value) {
    throw new Error("useTheme must be used inside ThemeProvider.");
  }

  return value;
}
