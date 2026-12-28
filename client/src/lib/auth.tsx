"use client";

import { usePathname } from "next/navigation";
import { publicLocale } from "./locale";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import type { CurrentUser, LoginResponse } from "@/lib/api";

let restoration: Promise<{tokens: LoginResponse; currentUser: CurrentUser}> | null = null;
function restoreAuthSession() {
  if (!restoration) {
    const request = import("@/lib/api").then(async ({ refreshToken, getCurrentUser }) => {
      const tokens = await refreshToken();
      return { tokens, currentUser: await getCurrentUser(tokens.access) };
    });
    restoration = request;
    void request.finally(() => {
      if (restoration === request) restoration = null;
    }).catch(() => {});
  }
  return restoration;
}

type AuthContextValue = {
  accessToken: string | null;
  user: CurrentUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  sessionUnavailable: boolean;
  retrySession: () => void;
  setTokens: (
    access: string,
    user: CurrentUser,
  ) => void;
  updateUser: (user: CurrentUser) => void;
  logout: () => Promise<void>;
};

const AuthContext = createContext<
  AuthContextValue | undefined
>(undefined);

export function AuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [accessToken, setAccessToken] =
    useState<string | null>(null);

  const [user, setUser] =
    useState<CurrentUser | null>(null);

  const [isLoading, setIsLoading] =
    useState(true);
  const [skippedPublicProbe, setSkippedPublicProbe] = useState(false);
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const pathname = usePathname();
  const isPublic = Boolean(publicLocale(pathname));
  const sessionVersion = useRef(0);
  const restored = useRef(false);
  const datePreferences = useRef<BroadcastChannel | null>(null);
  const accountId = user?.id;

  useEffect(() => {
    if (accountId === undefined || typeof window.BroadcastChannel !== "function") return;
    const channel = new BroadcastChannel("teamboard:date-preferences");
    datePreferences.current = channel;
    channel.onmessage = ({ data }) => {
      if (data?.id !== accountId || !["gregory", "persian"].includes(data.calendar_system)
          || !["UTC", "Asia/Tehran"].includes(data.time_zone)) return;
      setUser(current => current && current.id === accountId
        ? { ...current, calendar_system: data.calendar_system, time_zone: data.time_zone }
        : current);
    };
    return () => {
      datePreferences.current = null;
      channel.close();
    };
  }, [accountId]);

  const clearAuth = useCallback(() => {
    setAccessToken(null);
    setUser(null);
  }, []);

  const setTokens = useCallback(
    (
      access: string,
      currentUser: CurrentUser,
    ) => {
      sessionVersion.current++;
      setAccessToken(access);
      setUser(currentUser);
      setSessionUnavailable(false);
      setIsLoading(false);
    },
    [],
  );

  const updateUser = useCallback((updatedUser: CurrentUser) => {
    setUser(updatedUser);
    const { id, calendar_system, time_zone } = updatedUser;
    datePreferences.current?.postMessage({ id, calendar_system, time_zone });
  }, []);

  const retrySession = useCallback(() => {
    sessionVersion.current++;
    restored.current = false;
    setIsLoading(true);
    setSessionUnavailable(false);
    setAttempt((previous) => previous + 1);
  }, []);

  useEffect(() => {
    const version = sessionVersion.current;
    let cancelled = false;
    const isCurrent = () => !cancelled && version === sessionVersion.current;

    async function restoreSession() {
      await Promise.resolve();
      if (!isCurrent()) return;
      const hasSession = document.cookie.split(";").some(cookie => cookie.trim() === "teamboard-session=1");
      if (restored.current || (version !== 0 && !attempt)) return;
      if (isPublic && !hasSession) {
        setSkippedPublicProbe(true);
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      setSkippedPublicProbe(false);
      try {
        /*
        * The refresh token lives in an HttpOnly cookie.
        * JavaScript cannot read it.
        *
        * We therefore ask the backend for a fresh access token.
        * The browser automatically includes the refresh cookie.
        */
        const {tokens,currentUser} = await restoreAuthSession();

        if (isCurrent()) {
          setAccessToken(tokens.access);
          setUser(currentUser);
        }
      } catch (error) {
        if (isCurrent()) {
          clearAuth();
          const expired = error instanceof Error && error.name === "ApiError" &&
            "status" in error && error.status === 401;
          if (expired) {
            document.cookie = "teamboard-session=; Max-Age=0; Path=/; SameSite=Lax";
          }
          setSessionUnavailable(!expired);
        }
      } finally {
        if (isCurrent()) {
          restored.current = true;
          setIsLoading(false);
        }
      }
    }

    function handleTokenRefreshed(
      event: Event,
    ) {
      const customEvent =
        event as CustomEvent<{
          accessToken: string;
        }>;

      const newAccessToken =
        customEvent.detail?.accessToken;

      if (newAccessToken) {
        setAccessToken(newAccessToken);
      }
    }

    function handleAuthLogout() {
      clearAuth();
    }

    window.addEventListener(
      "teamboard:auth-refreshed",
      handleTokenRefreshed,
    );

    window.addEventListener(
      "teamboard:auth-logout",
      handleAuthLogout,
    );

    // The marker is only a hint. Protected routes always verify the HttpOnly session.
    void restoreSession();

    return () => {
      cancelled = true;
      window.removeEventListener(
        "teamboard:auth-refreshed",
        handleTokenRefreshed,
      );

      window.removeEventListener(
        "teamboard:auth-logout",
        handleAuthLogout,
      );
    };
  }, [attempt, clearAuth, isPublic]);

  const logout = useCallback(async () => {
    sessionVersion.current++;
    if (accessToken) {
      const { logout: logoutApi } = await import("@/lib/api");
      await logoutApi(accessToken);
    }
    clearAuth();
    setIsLoading(false);
    setSessionUnavailable(false);
  }, [accessToken, clearAuth]);

  return (
    <AuthContext.Provider
      value={{
        accessToken,
        user,
        isAuthenticated: Boolean(
          accessToken && user,
        ),
        isLoading: isLoading || (!isPublic && skippedPublicProbe),
        sessionUnavailable,
        retrySession,
        setTokens,
        updateUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      "useAuth must be used inside AuthProvider",
    );
  }

  return context;
}
