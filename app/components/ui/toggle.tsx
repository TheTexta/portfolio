"use client";

import { cn } from "@/lib/cn";

type ToggleProps = {
  label: string;
  checked: boolean;
  compact?: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
};

export default function Toggle({
  label,
  checked,
  compact = false,
  disabled,
  onChange,
  className,
}: ToggleProps) {
  return (
    <label
      className={cn(
        "toggle-control inline-flex cursor-pointer items-center gap-2 text-ink uppercase has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50",
        className,
      )}
    >
      <span className={compact ? "sr-only" : undefined}>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="absolute size-px overflow-hidden opacity-0"
      />
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex shrink-0 items-center border border-ink p-0.5",
          compact ? "h-3 w-8" : "h-[18px] w-[34px]",
        )}
      >
        <span
          className={cn(
            "block bg-ink transition-transform duration-150 motion-reduce:transition-none",
            compact ? "h-1.5 w-3.5" : "size-3",
            checked && (compact ? "translate-x-3" : "translate-x-4"),
          )}
        />
      </span>
    </label>
  );
}
