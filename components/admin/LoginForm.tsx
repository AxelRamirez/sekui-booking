"use client";

import { useActionState } from "react";
import { signIn } from "@/app/admin/actions/auth";
import { initialFormState } from "@/app/actions/form-state";

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, initialFormState);

  return (
    <form action={action} className="card flex flex-col gap-4 p-6">
      <h1 className="heading text-2xl">Iniciar sesión</h1>
      <label>
        <span className="label">Correo</span>
        <input name="email" type="email" required autoComplete="username" className="field" />
      </label>
      <label>
        <span className="label">Contraseña</span>
        <input name="password" type="password" required autoComplete="current-password" className="field" />
      </label>
      {state.status === "error" && (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
