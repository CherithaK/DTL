import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken } from '../api';
import { getTranslations, normalizeLanguage, TranslationDict } from '../i18n';
import { Household, Language, User } from '../types';

interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface AppContextValue {
  user: User | null;
  household: Household | null;
  allergies: string[];
  language: Language;
  t: TranslationDict;
  loading: boolean;
  setLanguage: (lang: Language) => Promise<void>;
  refreshSession: () => Promise<void>;
  setAuthSession: (token: string, user: User) => Promise<void>;
  logout: () => Promise<void>;
  notify: (text: string, type?: 'success' | 'error' | 'info') => void;
}

const AppContext = createContext<AppContextValue | null>(null);
const LANG_KEY = 'hearth_language';

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [allergies, setAllergies] = useState<string[]>([]);
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem(LANG_KEY);
    return normalizeLanguage(saved);
  });
  useEffect(() => {
    document.documentElement.lang = language + '-IN';
    localStorage.setItem(LANG_KEY, language);
  }, [language]);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((text: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const refreshSession = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setHousehold(null);
      setAllergies([]);
      setLoading(false);
      return;
    }
    try {
      const data = await apiFetch<{
        user: User;
        household: Household | null;
        allergies: { allergen: string }[];
      }>('/api/auth/me');
      setUser(data.user);
      setHousehold(data.household);
      setAllergies((data.allergies || []).map((a) => a.allergen));
      setLanguageState(normalizeLanguage(data.user.language));
    } catch {
      setStoredToken(null);
      setUser(null);
      setHousehold(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const setLanguage = async (lang: Language) => {
    setLanguageState(lang);
    if (user) {
      try {
        const res = await apiFetch<{ user: User }>('/api/auth/language', {
          method: 'PATCH',
          body: JSON.stringify({ language: lang }),
        });
        setUser(res.user);
      } catch (err) {
        setLanguageState(language);
        notify((err as Error).message, 'error');
      }
    }
  };

  const setAuthSession = async (token: string, nextUser: User) => {
    setStoredToken(token);
    setUser(nextUser);
    await refreshSession();
  };

  const logout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
    setHousehold(null);
    setAllergies([]);
  };

  const t = getTranslations(language);

  return (
    <AppContext.Provider
      value={{
        user,
        household,
        allergies,
        language,
        t,
        loading,
        setLanguage,
        refreshSession,
        setAuthSession,
        logout,
        notify,
      }}
    >
      {children}
      {/* Global toast container */}
      <div
        aria-live="polite"
        className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-50 flex flex-col gap-2 pointer-events-none"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-xl px-4 py-3 text-sm font-medium shadow-md border transition-all ${
              toast.type === 'error'
                ? 'bg-[#FCECE9] text-[#B84A39] border-[#E8BEB6]'
                : toast.type === 'success'
                  ? 'bg-[#E9F0EA] text-[#3F5C44] border-[#C6D9C9]'
                  : 'bg-white text-[#2C2A29] border-[#E5DDD0]'
            }`}
          >
            {toast.text}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
