import { create } from 'zustand';
import { api, setApiAccessToken, setApiTokenListener, type ApiUser } from '../services/api';

interface AuthState {
  user: ApiUser | null;
  ready: boolean;
  init: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<{ message: string; devVerificationToken?: string }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const SESSION_HINT_KEY = 'apni_has_session';
const hasSessionHint = () =>
  typeof window !== 'undefined' &&
  (localStorage.getItem(SESSION_HINT_KEY) === '1' || document.cookie.includes('apni_csrf='));

export const useAuth = create<AuthState>((set, get) => {
  setApiTokenListener((token) => {
    if (!token) {
      if (typeof window !== 'undefined') localStorage.removeItem(SESSION_HINT_KEY);
      set({ user: null });
    }
  });

  return {
    user: null,
    ready: false,

    async init() {
      if (get().ready || !navigator.onLine) return;
      if (!hasSessionHint()) {
        set({ user: null, ready: true });
        return;
      }
      try {
        const ok = await api.refresh();
        if (ok) {
          const { user } = await api.me();
          set({ user, ready: true });
          return;
        }
      } catch {
        // Backend offline or not signed in: local-first editor still works
      }
      if (typeof window !== 'undefined') localStorage.removeItem(SESSION_HINT_KEY);
      set({ user: null, ready: true });
    },

    async login(email, password) {
      const res = await api.login({ email, password });
      setApiAccessToken(res.accessToken);
      if (typeof window !== 'undefined') localStorage.setItem(SESSION_HINT_KEY, '1');
      try {
        const me = await api.me();
        set({ user: me.user, ready: true });
      } catch {
        set({ user: res.user, ready: true });
      }
    },

    async register(email, password, displayName) {
      const res = await api.register({ email, password, displayName });
      return { message: res.message, devVerificationToken: res.devVerificationToken };
    },

    async logout() {
      try {
        await api.logout();
      } catch {
        // Ignore network failure on logout
      }
      if (typeof window !== 'undefined') localStorage.removeItem(SESSION_HINT_KEY);
      setApiAccessToken(null);
      set({ user: null });
    },

    async refreshUser() {
      try {
        const { user } = await api.me();
        set({ user });
      } catch {
        set({ user: null });
      }
    },
  };
});
