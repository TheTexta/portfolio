"use client";

import { cn } from "@/lib/cn";

type ToggleProps = {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
};

export default function Toggle({
  label,
  checked,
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
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="absolute size-px overflow-hidden opacity-0"
      />
      <span
        aria-hidden="true"
        className="inline-flex h-[18px] w-[34px] shrink-0 items-center border border-ink p-0.5"
      >
        <span
          className={cn(
            "block size-3 bg-ink transition-transform duration-150 motion-reduce:transition-none",
            checked && "translate-x-4",
          )}
        />
      </span>
    </label>
  );
}
