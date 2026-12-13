"use client";

import { useTheme } from "@/app/components/theme/theme-provider";
import Toggle from "./toggle";

export default function ThemeToggle({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const { darkMode, toggleTheme } = useTheme();

  return (
    <Toggle
      label={compact ? "Dark mode" : darkMode ? "Light" : "Dark"}
      compact={compact}
      checked={darkMode}
      onChange={toggleTheme}
      className={className}
    />
  );
}
