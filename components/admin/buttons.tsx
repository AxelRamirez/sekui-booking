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
  const { pending } = useFormStatus();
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
      {pending ? "Guardando…" : children}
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
