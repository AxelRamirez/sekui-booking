"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

/** Submit button that shows progress while its form's Server Action runs. */
export function SubmitButton({
  children,
  className = "btn btn-primary btn-sm",
  confirm,
  name,
  value,
}: {
  children: React.ReactNode;
  className?: string;
  /** Asks before submitting (for destructive actions). */
  confirm?: string;
  name?: string;
  value?: string;
}) {
  const { pending, data } = useFormStatus();
  // In a form with several actions, only the button that was pressed shows progress.
  const active = pending && (name ? data?.get(name) === value : true);
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      className={className}
      onClick={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      {active ? "Guardando…" : children}
    </button>
  );
}

export function CopyButton({ text, label = "Copiar" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="text-xs text-muted underline underline-offset-4"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "Copiado ✓" : label}
    </button>
  );
}

/** A free day in a calendar: clicking it submits the surrounding form with that date, after confirming. */
export function DayButton({ date, day, confirm, className = "" }: { date: string; day: number; confirm: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name="date"
      value={date}
      disabled={pending}
      title={confirm}
      className={`group flex size-full flex-col items-center justify-center rounded-lg text-sm hover:bg-accent hover:text-accent-fg disabled:opacity-40 ${className}`}
      onClick={(event) => {
        if (!window.confirm(confirm)) event.preventDefault();
      }}
    >
      {day}
      <span className="text-[10px] leading-none opacity-0 group-hover:opacity-100">+</span>
    </button>
  );
}
