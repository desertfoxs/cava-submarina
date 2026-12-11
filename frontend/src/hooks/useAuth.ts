"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ApiUnauthorizedError,
  createUserApi,
  fetchMeWithApi,
  isRemoteApiConfigured,
  listUsersApi,
  loginWithApi,
  setApiAuthToken,
  updateUserApi,
} from "@/lib/apiClient";
import type { AuthUser, RolUsuarioSistema } from "@/types/domain";

const AUTH_SESSION_KEY = "cava_submarina_auth_session_v11";
const DEMO_USERS_KEY = "cava_submarina_demo_users_v11";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

interface StoredAuthSession {
  token: string;
  user: AuthUser;
  expiresAt: string;
  mode: "api" | "demo";
}

interface DemoUserRecord extends AuthUser {
  password: string;
}

const DEFAULT_DEMO_USERS: DemoUserRecord[] = [
  {
    id: "USR-01",
    codigo_operario: "ADM-01",
    username: "admin",
    nombre_completo: "Administrador Cava",
    rol: "ADMIN",
    password: "admin123",
    activo: true,
    ultimo_acceso: null,
    created_at: "2026-12-01T09:00:00.000Z",
  },
  {
    id: "USR-02",
    codigo_operario: "OP-MUE-04",
    username: "msalgado",
    nombre_completo: "Martín Salgado",
    rol: "OPERARIO",
    password: "operario123",
    activo: true,
    ultimo_acceso: null,
    created_at: "2026-12-01T09:00:00.000Z",
  },
  {
    id: "USR-03",
    codigo_operario: "AUD-01",
    username: "auditor",
    nombre_completo: "Auditoría Bodegas",
    rol: "LECTURA",
    password: "lectura123",
    activo: true,
    ultimo_acceso: null,
    created_at: "2026-12-01T09:00:00.000Z",
  },
];

function stripPassword(record: DemoUserRecord): AuthUser {
  const { password: _pw, ...pub } = record;
  void _pw;
  return pub;
}

function loadDemoUsers(): DemoUserRecord[] {
  if (typeof window === "undefined") return DEFAULT_DEMO_USERS;
  try {
    const raw = window.localStorage.getItem(DEMO_USERS_KEY);
    if (!raw) return DEFAULT_DEMO_USERS;
    const parsed = JSON.parse(raw) as DemoUserRecord[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // Usar defaults
  }
  return DEFAULT_DEMO_USERS;
}

function saveDemoUsers(users: DemoUserRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEMO_USERS_KEY, JSON.stringify(users));
  } catch {
    // Ignorar error de cuota
  }
}

function loadStoredSession(): StoredAuthSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAuthSession;
    if (!parsed?.token || !parsed?.user || !parsed?.expiresAt) return null;
    if (new Date(parsed.expiresAt).getTime() <= Date.now()) {
      window.localStorage.removeItem(AUTH_SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function persistSession(session: StoredAuthSession | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!session) {
      window.localStorage.removeItem(AUTH_SESSION_KEY);
    } else {
      window.localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignorar error de cuota
  }
}

export function useAuth() {
  const [session, setSession] = useState<StoredAuthSession | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [usersList, setUsersList] = useState<AuthUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);

  // Hidratación inicial de sesión (Offline-First 7 días)
  useEffect(() => {
    let active = true;
    const init = async () => {
      const saved = loadStoredSession();
      if (!saved) {
        if (active) setAuthReady(true);
        return;
      }

      setApiAuthToken(saved.token);
      if (active) setSession(saved);

      // Si hay API remota y hay red, validar en segundo plano sin romper trabajo offline
      if (saved.mode === "api" && isRemoteApiConfigured() && navigator.onLine) {
        try {
          const freshUser = await fetchMeWithApi();
          if (active) {
            const updated: StoredAuthSession = { ...saved, user: freshUser };
            persistSession(updated);
            setSession(updated);
          }
        } catch (err) {
          if (err instanceof ApiUnauthorizedError && active) {
            setApiAuthToken(null);
            persistSession(null);
            setSession(null);
            setAuthNotice(
              "Tu sesión expiró o tu cuenta fue desactivada. Iniciá sesión nuevamente (tus cambios offline siguen a salvo en IndexedDB)."
            );
          }
          // Si falla la red, mantenemos la sesión offline de 7 días sin interrumpir al operario
        }
      }

      if (active) setAuthReady(true);
    };

    void init();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (username: string, password: string): Promise<void> => {
    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser || !password) {
      throw new Error("Ingresá tu nombre de usuario y contraseña.");
    }

    // 1. Intentar contra API Backend si está configurada
    if (isRemoteApiConfigured()) {
      try {
        const res = await loginWithApi(cleanUser, password);
        const nextSession: StoredAuthSession = {
          token: res.access_token,
          user: res.user,
          expiresAt: res.expires_at,
          mode: "api",
        };
        setApiAuthToken(res.access_token);
        persistSession(nextSession);
        setSession(nextSession);
        setAuthNotice(null);
        return;
      } catch (err) {
        // Si fue error de red (TypeError: Failed to fetch), permitir respaldo demo local si existe cuenta
        const isNetworkError = err instanceof TypeError;
        if (!isNetworkError) {
          throw err;
        }
      }
    }

    // 2. Respaldo modo Demo Local (sin backend o sin señal en pruebas)
    const demoUsers = loadDemoUsers();
    const matched = demoUsers.find((u) => u.username === cleanUser);
    if (!matched || !matched.activo || matched.password !== password) {
      throw new Error("Usuario o contraseña incorrectos, o cuenta desactivada.");
    }

    const nowIso = new Date().toISOString();
    const updatedDemo = demoUsers.map((u) =>
      u.id === matched.id ? { ...u, ultimo_acceso: nowIso } : u
    );
    saveDemoUsers(updatedDemo);

    const publicUser = stripPassword({ ...matched, ultimo_acceso: nowIso });
    const nextSession: StoredAuthSession = {
      token: `DEMO-TOKEN-${matched.id}-${Date.now().toString(36)}`,
      user: publicUser,
      expiresAt: new Date(Date.now() + SEVEN_DAYS_MS).toISOString(),
      mode: "demo",
    };
    setApiAuthToken(null);
    persistSession(nextSession);
    setSession(nextSession);
    setAuthNotice(null);
  }, []);

  const logout = useCallback((notice?: string) => {
    setApiAuthToken(null);
    persistSession(null);
    setSession(null);
    setUsersList([]);
    setAuthNotice(notice ?? null);
  }, []);

  const refreshUsers = useCallback(async () => {
    if (!session || session.user.rol !== "ADMIN") return;
    setUsersLoading(true);
    try {
      if (session.mode === "api" && isRemoteApiConfigured()) {
        const list = await listUsersApi();
        setUsersList(list);
      } else {
        setUsersList(loadDemoUsers().map(stripPassword));
      }
    } catch (err) {
      if (err instanceof ApiUnauthorizedError) {
        logout("Tu sesión expiró. Iniciá sesión nuevamente para administrar usuarios.");
      } else {
        throw err;
      }
    } finally {
      setUsersLoading(false);
    }
  }, [session, logout]);

  const createUser = useCallback(
    async (input: {
      username: string;
      codigo_operario: string;
      nombre_completo: string;
      rol: RolUsuarioSistema;
      password: string;
    }) => {
      if (!session || session.user.rol !== "ADMIN") {
        throw new Error("Solo un administrador puede crear usuarios.");
      }
      if (session.mode === "api" && isRemoteApiConfigured()) {
        const created = await createUserApi(input);
        setUsersList((prev) => [...prev, created]);
        return created;
      }
      const list = loadDemoUsers();
      const cleanUser = input.username.trim().toLowerCase();
      const cleanCode = input.codigo_operario.trim().toUpperCase();
      if (list.some((u) => u.username === cleanUser)) {
        throw new Error(`El usuario "${cleanUser}" ya existe.`);
      }
      if (list.some((u) => u.codigo_operario === cleanCode)) {
        throw new Error(`El código "${cleanCode}" ya está en uso.`);
      }
      const created: DemoUserRecord = {
        id: `USR-${Date.now().toString(36).slice(-4).toUpperCase()}`,
        codigo_operario: cleanCode,
        username: cleanUser,
        nombre_completo: input.nombre_completo.trim(),
        rol: input.rol,
        password: input.password,
        activo: true,
        ultimo_acceso: null,
        created_at: new Date().toISOString(),
      };
      const next = [...list, created];
      saveDemoUsers(next);
      setUsersList(next.map(stripPassword));
      return stripPassword(created);
    },
    [session]
  );

  const updateUser = useCallback(
    async (
      userId: string,
      input: {
        nombre_completo?: string;
        rol?: RolUsuarioSistema;
        activo?: boolean;
        password?: string;
      }
    ) => {
      if (!session || session.user.rol !== "ADMIN") {
        throw new Error("Solo un administrador puede modificar usuarios.");
      }
      if (session.mode === "api" && isRemoteApiConfigured()) {
        const updated = await updateUserApi(userId, input);
        setUsersList((prev) => prev.map((u) => (u.id === userId ? updated : u)));
        return updated;
      }
      const list = loadDemoUsers();
      const next = list.map((u) => {
        if (u.id !== userId) return u;
        return {
          ...u,
          nombre_completo: input.nombre_completo?.trim() ?? u.nombre_completo,
          rol: input.rol ?? u.rol,
          activo: input.activo ?? u.activo,
          password: input.password ? input.password : u.password,
          desactivado_en:
            input.activo === false
              ? new Date().toISOString()
              : input.activo === true
                ? null
                : u.desactivado_en,
        };
      });
      saveDemoUsers(next);
      const updated = next.find((u) => u.id === userId);
      if (!updated) throw new Error("Usuario no encontrado.");
      setUsersList(next.map(stripPassword));
      return stripPassword(updated);
    },
    [session]
  );

  return {
    user: session?.user ?? null,
    authMode: session?.mode ?? null,
    expiresAt: session?.expiresAt ?? null,
    authReady,
    authNotice,
    isAdmin: session?.user.rol === "ADMIN",
    isReadOnly: session?.user.rol === "LECTURA",
    usersList,
    usersLoading,
    login,
    logout,
    refreshUsers,
    createUser,
    updateUser,
    clearAuthNotice: () => setAuthNotice(null),
  };
}
