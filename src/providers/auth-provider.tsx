import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';

import { setProfileLocale, t } from '@/i18n';
import { api, ApiError, hasSession, type User } from '@/lib/api';
import { setCurrentVisit } from '@/lib/current-visit';
import { clearOfflineCache } from '@/lib/offline-cache';
import { initForms, resetForms, unsentCount } from '@/lib/forms/store';
import { startFormsSync, syncNow } from '@/lib/forms/sync';
import { clearQueue, flush, loadQueue, pendingCount } from '@/lib/queue';
import * as storage from '@/lib/secure-storage';

const USER_KEY = 'auth.user';

type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

type AuthContextValue = {
  status: AuthStatus;
  user: User | null;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<User | null>(null);

  const storeUser = useCallback(async (next: User) => {
    setProfileLocale(next.preferred_language);
    setUser(next);
    await storage.setItem(USER_KEY, JSON.stringify(next));
  }, []);

  const forceSignOut = useCallback(async () => {
    await api.logout();
    await clearQueue();
    await resetForms();
    await setCurrentVisit(null);
    await clearOfflineCache();
    await storage.deleteItem(USER_KEY);
    setUser(null);
    setStatus('signedOut');
  }, []);

  /** Story 1.5: never silently drop queued visits (or forms filled offline) on sign-out. */
  const signOut = useCallback(async () => {
    await flush();
    await syncNow().catch(() => undefined);
    const pending = pendingCount() + unsentCount();
    if (pending === 0) return forceSignOut();
    Alert.alert(t('sync.signOutPendingTitle'), t('sync.signOutPendingBody', { count: pending }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('sync.signOutAnyway'), style: 'destructive', onPress: () => void forceSignOut() },
    ]);
  }, [forceSignOut]);

  const refreshUser = useCallback(async () => {
    try {
      await storeUser(await api.me());
    } catch (error) {
      // Rejected credentials end the session; network errors keep the cached profile.
      if (error instanceof ApiError && error.status === 401) await forceSignOut();
      else throw error;
    }
  }, [forceSignOut, storeUser]);

  useEffect(() => {
    (async () => {
      await loadQueue();
      if (!(await hasSession())) {
        setStatus('signedOut');
        return;
      }
      const cached = await storage.getItem(USER_KEY);
      if (cached) {
        const parsed: User = JSON.parse(cached);
        setProfileLocale(parsed.preferred_language);
        setUser(parsed);
      }
      setStatus('signedIn');
      refreshUser().catch(() => undefined);
      flush().catch(() => undefined);
    })();
  }, [refreshUser]);

  const signIn = useCallback(
    async (username: string, password: string) => {
      await api.login(username, password);
      await storeUser(await api.me());
      setStatus('signedIn');
    },
    [storeUser],
  );

  // MIS forms live on the phone per user; sync them for as long as someone is signed in.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    initForms(userId)
      .then(() => {
        if (!cancelled) stop = startFormsSync();
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [userId]);

  const value = useMemo(
    () => ({ status, user, signIn, signOut, refreshUser }),
    [status, user, signIn, signOut, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
