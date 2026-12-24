"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { UserRole } from "../../lib/roles";
export interface SessionUser { id: string; email: string; name: string; role: UserRole; branchIds: string[]; active: boolean; }
interface AuthState { user: SessionUser | null; loading: boolean; error: string; reload: () => Promise<void>; }
const Context = createContext<AuthState | null>(null);
async function fetchSession(optional: boolean): Promise<SessionUser | null> {
  const response = await fetch(optional ? "/api/session/current" : "/api/session/me", { cache: "no-store" });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Không xác minh được phiên đăng nhập. Vui lòng thử lại.");
  return (await response.json()).data;
}
export function AuthProvider({ children, optional = false }: { children: ReactNode; optional?: boolean }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try {
      setUser(await fetchSession(optional)); setError("");
    } catch (e) { setUser(null); setError(e instanceof Error ? e.message : "Lỗi kết nối"); }
    finally { setLoading(false); }
  }, [optional]);
  useEffect(() => {
    let live = true;
    void fetchSession(optional).then(value => {
      if (live) { setUser(value); setError(""); }
    }).catch(e => {
      if (live) { setUser(null); setError(e.message); }
    }).finally(() => { if (live) setLoading(false); });
    const timer = optional ? undefined : setInterval(() => { void reload(); }, 30000);
    const expired = () => { void reload(); };
    window.addEventListener("hub:unauthorized", expired);
    window.addEventListener("focus", expired);
    return () => { live = false; clearInterval(timer); window.removeEventListener("hub:unauthorized", expired); window.removeEventListener("focus", expired); };
  }, [optional, reload]);
  return <Context.Provider value={{ user, loading, error, reload }}>{children}</Context.Provider>;
}
export function useAuth() {
  const context = useContext(Context);
  if (!context) throw new Error("AuthProvider required");
  return context;
}
