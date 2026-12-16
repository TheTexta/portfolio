import { describe, expect, it } from "vitest";
import {
  getThemeInitScript,
  THEME_MEDIA_QUERY,
  THEME_MOBILE_QUERY,
  THEME_STORAGE_KEY,
} from "@/lib/theme";

type ThemeInitOptions = {
  stored?: string | null;
  systemDark?: boolean;
  mobile?: boolean;
  storageUnavailable?: boolean;
};

function initializeTheme({
  stored = null,
  systemDark = false,
  mobile = false,
  storageUnavailable = false,
}: ThemeInitOptions = {}) {
  let dark = false;
  let requestedStorageKey: string | undefined;
  const style = { colorScheme: "" };
  const window = {
    localStorage: {
      getItem(key: string) {
        requestedStorageKey = key;
        if (storageUnavailable) throw new Error("Storage is unavailable");
        return stored;
      },
    },
    matchMedia(query: string) {
      return {
        matches:
          query === THEME_MEDIA_QUERY
            ? systemDark
            : query === THEME_MOBILE_QUERY
              ? mobile
              : false,
      };
    },
  };
  const document = {
    documentElement: {
      classList: {
        toggle(className: string, force: boolean) {
          expect(className).toBe("dark");
          dark = force;
        },
      },
      style,
    },
  };

  Function("window", "document", getThemeInitScript())(window, document);

  return { dark, colorScheme: style.colorScheme, requestedStorageKey };
}

describe("initial document theme", () => {
  it.each([
    { stored: "dark", systemDark: false, dark: true },
    { stored: "light", systemDark: true, dark: false },
    { stored: "system", systemDark: true, dark: true },
    { stored: null, systemDark: false, dark: false },
  ])(
    "honors the desktop stored preference $stored with system dark=$systemDark",
    ({ stored, systemDark, dark }) => {
      const result = initializeTheme({ stored, systemDark });

      expect(result.requestedStorageKey).toBe(THEME_STORAGE_KEY);
      expect(result.dark).toBe(dark);
      expect(result.colorScheme).toBe(dark ? "dark" : "light");
    },
  );

  it.each([true, false])(
    "uses the system theme on mobile even when the saved desktop preference conflicts (system dark=%s)",
    (systemDark) => {
      const result = initializeTheme({
        stored: systemDark ? "light" : "dark",
        systemDark,
        mobile: true,
      });

      expect(result.dark).toBe(systemDark);
      expect(result.colorScheme).toBe(systemDark ? "dark" : "light");
    },
  );

  it("falls back to the system theme when preference storage is unavailable", () => {
    const result = initializeTheme({ systemDark: true, storageUnavailable: true });

    expect(result.requestedStorageKey).toBe(THEME_STORAGE_KEY);
    expect(result.dark).toBe(true);
    expect(result.colorScheme).toBe("dark");
  });
});
