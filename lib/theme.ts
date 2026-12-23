export const THEME_STORAGE_KEY = "portfolio-theme";
export const THEME_MEDIA_QUERY = "(prefers-color-scheme: dark)";
export const THEME_MOBILE_QUERY = "(max-width: 639px)";
// Standalone project experiences keep their own, narrower control breakpoint.
const PORTFOLIO_PATH = /^\/(?:portfolio\/?|write-ups\/.*)?$/;
const PORTFOLIO_MOBILE_QUERY = "(width < 48rem)";

export function mobileThemeQuery(pathname: string) {
  return PORTFOLIO_PATH.test(pathname)
    ? PORTFOLIO_MOBILE_QUERY
    : THEME_MOBILE_QUERY;
}

export type ThemePreference = "light" | "dark" | "system";

export function getThemeInitScript() {
  return `
    (() => {
      const storageKey = ${JSON.stringify(THEME_STORAGE_KEY)};
      const mediaQuery = ${JSON.stringify(THEME_MEDIA_QUERY)};
      const mobileQuery = ${PORTFOLIO_PATH}.test(location.pathname)
        ? ${JSON.stringify(PORTFOLIO_MOBILE_QUERY)}
        : ${JSON.stringify(THEME_MOBILE_QUERY)};
      const root = document.documentElement;
      let preference = "system";

      try {
        const stored = window.localStorage.getItem(storageKey);
        preference =
          stored === "light" || stored === "dark" ? stored : "system";
      } catch {}

      const isDark =
        window.matchMedia(mobileQuery).matches
          ? window.matchMedia(mediaQuery).matches
          : preference === "dark" ||
            (preference === "system" && window.matchMedia(mediaQuery).matches);

      root.classList.toggle("dark", isDark);
      root.style.colorScheme = isDark ? "dark" : "light";
    })();
  `;
}
