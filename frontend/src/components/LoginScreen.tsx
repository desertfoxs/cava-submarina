"use client";

import { FormEvent, useState } from "react";
import { AlertTriangle, Eye, EyeOff, Lock, ShieldCheck, User, Waves } from "lucide-react";

interface LoginScreenProps {
  notice?: string | null;
  onLogin: (username: string, password: string) => Promise<void>;
}

const DEMO_ACCOUNTS = [
  {
    username: "admin",
    password: "admin123",
    label: "Admin (ADM-01)",
    desc: "Acceso total + Gestión de usuarios",
  },
  {
    username: "msalgado",
    password: "operario123",
    label: "Operario (OP-MUE-04)",
    desc: "Recepción, Checklist, Sellado y Extracción",
  },
  {
    username: "auditor",
    password: "lectura123",
    label: "Lectura (AUD-01)",
    desc: "Solo consulta de stock, cava y logs",
  },
] as const;

export function LoginScreen({ notice, onLogin }: LoginScreenProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onLogin(username, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar sesión.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#EEF2F6] text-[#0B192C] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border-4 border-slate-950 rounded-3xl shadow-2xl overflow-hidden">
        {/* Cabecera */}
        <div className="bg-[#0C2D48] text-white p-6 border-b-4 border-[#061A2B]">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-sky-500/20 border-2 border-sky-300/60 flex items-center justify-center shrink-0">
              <Waves className="w-7 h-7 text-sky-200" />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight leading-tight">
                CAVA SUBMARINA
              </h1>
              <p className="text-xs font-bold text-sky-200">
                Acceso Privado · Trazabilidad SDD v1.1
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {notice && (
            <div
              className="p-3 rounded-xl bg-amber-100 border-2 border-amber-500 text-amber-950 text-xs font-extrabold flex items-start gap-2"
              role="alert"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div
              className="p-3 rounded-xl bg-rose-100 border-2 border-rose-600 text-rose-950 text-xs font-extrabold flex items-start gap-2"
              role="alert"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-black uppercase text-slate-800 mb-1.5"
              >
                Usuario
              </label>
              <div className="relative">
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ej. msalgado"
                  className="w-full min-h-[52px] pl-11 pr-3 rounded-xl border-2 border-slate-500 bg-white font-mono text-base font-bold text-slate-950 focus:border-[#0052CC] focus:outline-none"
                />
                <User className="w-5 h-5 text-slate-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-black uppercase text-slate-800 mb-1.5"
              >
                Contraseña
              </label>
              <div className="relative flex items-center">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Ingresá tu contraseña"
                  className="w-full min-h-[52px] pl-11 pr-14 rounded-xl border-2 border-slate-500 bg-white text-base font-bold text-slate-950 focus:border-[#0052CC] focus:outline-none"
                />
                <Lock className="w-5 h-5 text-slate-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  className="min-h-[48px] min-w-[48px] absolute right-1 flex items-center justify-center text-slate-700 hover:text-slate-950 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[52px] rounded-xl bg-[#0052CC] hover:bg-[#003E99] disabled:bg-slate-400 text-white border-2 border-slate-950 font-black text-base flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <ShieldCheck className="w-5 h-5" />
              <span>{submitting ? "Verificando..." : "Ingresar al Sistema"}</span>
            </button>
          </form>

          <p className="text-xs font-bold text-slate-700 bg-slate-100 border border-slate-300 rounded-xl p-3">
            Sesión Offline-First válida por <strong>7 días</strong> para operar en muelle o embarcación sin señal. Todas las operaciones quedan firmadas con tu usuario en auditoría.
          </p>

          {/* Accesos rápidos de entorno Demo */}
          <div className="pt-3 border-t-2 border-slate-200 space-y-2">
            <span className="block text-xs font-black uppercase text-slate-600">
              Cuentas Demo (pruebas locales):
            </span>
            <div className="space-y-1.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.username}
                  type="button"
                  onClick={() => {
                    setUsername(acc.username);
                    setPassword(acc.password);
                    setError(null);
                  }}
                  className="w-full min-h-[48px] px-3 py-2 rounded-xl border-2 border-slate-300 bg-slate-50 hover:bg-blue-50 hover:border-[#0052CC] text-left flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <div>
                    <span className="block text-xs font-black text-slate-950">
                      {acc.label}{" "}
                      <span className="font-mono text-[#0052CC]">({acc.username})</span>
                    </span>
                    <span className="block text-xs font-semibold text-slate-600">{acc.desc}</span>
                  </div>
                  <span className="text-xs font-black text-[#0052CC] shrink-0">Completar</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
