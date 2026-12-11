"use client";

import { FormEvent, useEffect, useState } from "react";
import { KeyRound, ShieldCheck, UserCheck, UserPlus, UserX, X } from "lucide-react";
import type { AuthUser, RolUsuarioSistema } from "@/types/domain";

interface UsersAdminModalProps {
  open: boolean;
  currentUser: AuthUser;
  users: AuthUser[];
  loading: boolean;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onCreateUser: (input: {
    username: string;
    codigo_operario: string;
    nombre_completo: string;
    rol: RolUsuarioSistema;
    password: string;
  }) => Promise<AuthUser>;
  onUpdateUser: (
    userId: string,
    input: {
      nombre_completo?: string;
      rol?: RolUsuarioSistema;
      activo?: boolean;
      password?: string;
    }
  ) => Promise<AuthUser>;
}

export function UsersAdminModal({
  open,
  currentUser,
  users,
  loading,
  onClose,
  onRefresh,
  onCreateUser,
  onUpdateUser,
}: UsersAdminModalProps) {
  const [username, setUsername] = useState("");
  const [codigoOperario, setCodigoOperario] = useState("");
  const [nombreCompleto, setNombreCompleto] = useState("");
  const [rol, setRol] = useState<RolUsuarioSistema>("OPERARIO");
  const [password, setPassword] = useState("");
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; msg: string } | null>(null);
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState("");

  useEffect(() => {
    if (open) {
      void onRefresh();
    }
  }, [open, onRefresh]);

  if (!open) return null;

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const created = await onCreateUser({
        username,
        codigo_operario: codigoOperario,
        nombre_completo: nombreCompleto,
        rol,
        password,
      });
      setUsername("");
      setCodigoOperario("");
      setNombreCompleto("");
      setPassword("");
      setRol("OPERARIO");
      setFeedback({
        kind: "ok",
        msg: `Usuario "${created.username}" (${created.codigo_operario}) creado con rol ${created.rol}.`,
      });
    } catch (err) {
      setFeedback({
        kind: "err",
        msg: err instanceof Error ? err.message : "No se pudo crear el usuario.",
      });
    }
  };

  const handleToggleActive = async (u: AuthUser) => {
    setFeedback(null);
    try {
      const updated = await onUpdateUser(u.id, { activo: !u.activo });
      setFeedback({
        kind: "ok",
        msg: updated.activo
          ? `Usuario "${updated.username}" reactivado.`
          : `Usuario "${updated.username}" desactivado por baja lógica (su historial se preserva).`,
      });
    } catch (err) {
      setFeedback({
        kind: "err",
        msg: err instanceof Error ? err.message : "Error al cambiar estado del usuario.",
      });
    }
  };

  const handleChangeRole = async (u: AuthUser, nextRol: RolUsuarioSistema) => {
    setFeedback(null);
    try {
      const updated = await onUpdateUser(u.id, { rol: nextRol });
      setFeedback({
        kind: "ok",
        msg: `Rol de "${updated.username}" actualizado a ${updated.rol}.`,
      });
    } catch (err) {
      setFeedback({
        kind: "err",
        msg: err instanceof Error ? err.message : "Error al cambiar rol.",
      });
    }
  };

  const handleResetPassword = async (e: FormEvent, u: AuthUser) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await onUpdateUser(u.id, { password: resetPassword });
      setResetTargetId(null);
      setResetPassword("");
      setFeedback({
        kind: "ok",
        msg: `Contraseña blanqueada para "${u.username}".`,
      });
    } catch (err) {
      setFeedback({
        kind: "err",
        msg: err instanceof Error ? err.message : "Error al blanquear contraseña.",
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="users-modal-title"
    >
      <div className="bg-white border-4 border-slate-950 rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="p-4 border-b-2 border-slate-300 bg-slate-100 flex items-center justify-between gap-2">
          <div>
            <h3 id="users-modal-title" className="text-lg font-black text-slate-950 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#0052CC]" />
              <span>Gestión de Usuarios y Roles (ADMIN)</span>
            </h3>
            <p className="text-xs font-bold text-slate-700">
              Sin auto-registro público · Baja lógica (nunca DELETE físico) · Preparado para migración Keycloak
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar gestión de usuarios"
            className="min-h-[48px] min-w-[48px] rounded-xl border-2 border-slate-400 bg-white flex items-center justify-center text-slate-900 hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-5">
          {feedback && (
            <div
              className={`p-3 rounded-xl border-2 text-xs font-extrabold ${
                feedback.kind === "ok"
                  ? "bg-emerald-50 border-emerald-600 text-emerald-950"
                  : "bg-rose-50 border-rose-600 text-rose-950"
              }`}
            >
              {feedback.msg}
            </div>
          )}

          {/* Formulario Alta de Usuario */}
          <form
            onSubmit={handleCreate}
            className="p-4 rounded-2xl bg-blue-50 border-2 border-[#0052CC] space-y-3"
          >
            <h4 className="text-xs font-black uppercase text-[#0052CC] flex items-center gap-1.5">
              <UserPlus className="w-4 h-4" />
              <span>Dar de alta nuevo usuario</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                minLength={3}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Usuario corto (ej. rpereyra)"
                className="min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white font-mono text-sm font-bold text-slate-950"
              />
              <input
                type="text"
                required
                value={codigoOperario}
                onChange={(e) => setCodigoOperario(e.target.value)}
                placeholder="Código operario (ej. OP-MUE-05)"
                className="min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white font-mono text-sm font-bold text-slate-950"
              />
              <input
                type="text"
                required
                value={nombreCompleto}
                onChange={(e) => setNombreCompleto(e.target.value)}
                placeholder="Nombre completo (ej. Roberto Pereyra)"
                className="min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-sm font-bold text-slate-950"
              />
              <select
                value={rol}
                onChange={(e) => setRol(e.target.value as RolUsuarioSistema)}
                className="min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-sm font-extrabold text-slate-950"
              >
                <option value="OPERARIO">OPERARIO (Campo: 1, 2 y 3)</option>
                <option value="LECTURA">LECTURA (Solo consulta y auditoría)</option>
                <option value="ADMIN">ADMIN (Total + Usuarios)</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Contraseña inicial (mín. 6 caracteres)"
                className="flex-1 min-w-[200px] min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-sm font-bold text-slate-950"
              />
              <button
                type="submit"
                className="min-h-[48px] px-5 rounded-xl bg-[#0052CC] hover:bg-[#003E99] text-white border-2 border-slate-950 font-black text-sm cursor-pointer"
              >
                Crear Usuario
              </button>
            </div>
          </form>

          {/* Lista de Usuarios */}
          <div className="space-y-2.5">
            <h4 className="text-sm font-black text-slate-950">
              Usuarios Registrados ({users.length}) {loading && "· Cargando..."}
            </h4>
            <div className="space-y-2">
              {users.map((u) => {
                const isSelf = u.id === currentUser.id;
                return (
                  <div
                    key={u.id}
                    className={`p-3.5 rounded-xl border-2 space-y-2.5 ${
                      u.activo ? "bg-white border-slate-300" : "bg-slate-100 border-slate-400 opacity-80"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-black px-2 py-0.5 rounded bg-slate-950 text-white">
                            {u.codigo_operario}
                          </span>
                          <span className="font-mono text-sm font-black text-[#0052CC]">
                            @{u.username}
                          </span>
                          <span
                            className={`text-xs font-black px-2 py-0.5 rounded border ${
                              u.activo
                                ? "bg-emerald-100 border-emerald-500 text-emerald-950"
                                : "bg-rose-100 border-rose-500 text-rose-950"
                            }`}
                          >
                            {u.activo ? "ACTIVO" : "INACTIVO"}
                          </span>
                          {isSelf && (
                            <span className="text-xs font-black px-2 py-0.5 rounded bg-blue-100 text-[#0052CC]">
                              Tu sesión
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-extrabold text-slate-950 mt-0.5">
                          {u.nombre_completo}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Rol de ${u.username}`}
                          value={u.rol}
                          disabled={isSelf}
                          onChange={(e) =>
                            void handleChangeRole(u, e.target.value as RolUsuarioSistema)
                          }
                          className="min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-xs font-black text-slate-950 disabled:bg-slate-100"
                        >
                          <option value="ADMIN">ADMIN</option>
                          <option value="OPERARIO">OPERARIO</option>
                          <option value="LECTURA">LECTURA</option>
                        </select>

                        <button
                          type="button"
                          onClick={() => {
                            setResetTargetId(resetTargetId === u.id ? null : u.id);
                            setResetPassword("");
                          }}
                          className="min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-slate-50 hover:bg-slate-200 text-slate-900 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer"
                        >
                          <KeyRound className="w-4 h-4" />
                          <span>Clave</span>
                        </button>

                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => void handleToggleActive(u)}
                            className={`min-h-[48px] px-3 rounded-xl border-2 font-black text-xs flex items-center gap-1.5 cursor-pointer ${
                              u.activo
                                ? "bg-rose-50 hover:bg-rose-700 text-rose-900 hover:text-white border-rose-500"
                                : "bg-emerald-50 hover:bg-emerald-700 text-emerald-900 hover:text-white border-emerald-600"
                            }`}
                          >
                            {u.activo ? (
                              <>
                                <UserX className="w-4 h-4" />
                                <span>Desactivar</span>
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-4 h-4" />
                                <span>Reactivar</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {resetTargetId === u.id && (
                      <form
                        onSubmit={(e) => void handleResetPassword(e, u)}
                        className="flex flex-wrap gap-2 pt-2 border-t border-slate-200"
                      >
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={resetPassword}
                          onChange={(e) => setResetPassword(e.target.value)}
                          placeholder={`Nueva contraseña para @${u.username} (mín. 6)`}
                          className="flex-1 min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-xs font-bold text-slate-950"
                        />
                        <button
                          type="submit"
                          className="min-h-[48px] px-4 rounded-xl bg-slate-950 text-white font-black text-xs cursor-pointer"
                        >
                          Guardar Clave
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
