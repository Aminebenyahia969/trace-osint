import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, UNAUTHENTICATED_EVENT } from '../api/client';

const AuthContext = createContext(null);

// Session state. The session itself lives in an HttpOnly cookie the
// browser sends automatically; this only mirrors who is signed in.
export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', user: null, error: null });

  useEffect(() => {
    let cancelled = false;

    api
      .me()
      .then((result) => !cancelled && setState({ status: 'authenticated', user: result.user, error: null }))
      .catch((error) => {
        if (cancelled) return;
        // 401 means signed out; anything else means the backend is unreachable.
        setState({ status: 'anonymous', user: null, error: error.status === 401 ? null : error.message });
      });

    const onExpired = () => setState((current) =>
      current.status === 'authenticated'
        ? { status: 'anonymous', user: null, error: 'Your session has expired. Please sign in again.' }
        : current
    );

    window.addEventListener(UNAUTHENTICATED_EVENT, onExpired);
    return () => {
      cancelled = true;
      window.removeEventListener(UNAUTHENTICATED_EVENT, onExpired);
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const result = await api.login(email, password);
    setState({ status: 'authenticated', user: result.user, error: null });
    return result.user;
  }, []);

  const register = useCallback(async (name, email, password) => {
    const result = await api.register(name, email, password);
    setState({ status: 'authenticated', user: result.user, error: null });
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setState({ status: 'anonymous', user: null, error: null });
    }
  }, []);

  return (
    <AuthContext.Provider value={{ ...state, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}
