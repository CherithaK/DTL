import React, { useState } from 'react';
import { Globe, Home as HomeIcon, KeyRound, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../api';
import { useApp } from '../context/AppContext';
import { SUPPORTED_LANGUAGES } from '../i18n';
import { User } from '../types';
import { AllergySelector } from '../components/AllergySelector';

export const OnboardingPage: React.FC = () => {
  const { user, language, setLanguage, setAuthSession, refreshSession, t, notify } = useApp();

  // Auth state
  const [authMode, setAuthMode] = useState<'login' | 'register'>('register');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Household setup state
  const [setupMode, setSetupMode] = useState<'create' | 'join'>('create');
  const [householdName, setHouseholdName] = useState('');
  const [isCook, setIsCook] = useState(true);
  const [joiningCode, setJoiningCode] = useState('');
  const [allergies, setAllergies] = useState<string[]>([]);

  async function enterDemo() {
    setSubmitting(true);
    try {
      const result = await apiFetch<{token:string; user:User}>('/api/auth/demo',{method:'POST',body:JSON.stringify({language})});
      await setAuthSession(result.token, result.user);
    } catch (error) {
      notify((error as Error).message, 'error');
    } finally { setSubmitting(false); }
  }

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (authMode === 'register') {
        const res = await apiFetch<{ token: string; user: User }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ username, displayName: displayName || username, password, language }),
        });
        await setAuthSession(res.token, res.user);
        notify('Account created!', 'success');
      } else {
        const res = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        });
        await setAuthSession(res.token, res.user);
        notify('Welcome back!', 'success');
      }
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleHouseholdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (setupMode === 'create') {
        await apiFetch('/api/households', {
          method: 'POST',
          body: JSON.stringify({ name: householdName, isCook, allergies }),
        });
        notify('Household created!', 'success');
      } else {
        await apiFetch('/api/households/join', {
          method: 'POST',
          body: JSON.stringify({ joiningCode, allergies }),
        });
        notify('Joined household!', 'success');
      }
      await refreshSession();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-6">
        {/* Brand Header */}
        <header className="relative isolate overflow-hidden rounded-3xl bg-[#34291f] text-white">
          <img src="/meals/dosa-cover.webp" alt="" className="absolute inset-0 -z-20 w-full h-full object-cover" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/85 via-black/55 to-black/10" />
          <div className="p-6 pt-12">
            <img src="/icons/hearth-192.png" width="40" height="40" alt="" className="rounded-xl mb-3" />
            <h1 className="text-4xl font-bold tracking-tight">{t.appName}</h1>
            <p className="text-sm mt-2 max-w-56">{t.onboarding.introTitle}</p>
          </div>
        </header>

        {!user && <div className="space-y-2 text-center">
          <button type="button" onClick={enterDemo} disabled={submitting}
            className="w-full rounded-2xl py-4 px-5 bg-[#264535] text-white font-bold shadow-sm disabled:opacity-60">
            {submitting ? t.common.loading : t.call.demo+' →'}
          </button>
          <p className="text-sm text-[#62594e]">{t.call.demoHint}</p>
        </div>}

        {/* Language Selector */}
        <div className="bg-white rounded-2xl border border-[#E5DDD0] p-4">
          <label className="flex items-center gap-2 text-xs font-semibold text-[#6B6560] mb-2.5">
            <Globe className="w-4 h-4 text-[#C86D51]" />
            {t.onboarding.chooseLanguage}
          </label>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-5">
            {SUPPORTED_LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                type="button"
                disabled={submitting}
                lang={lang.code} aria-pressed={language === lang.code}
                onClick={() => setLanguage(lang.code)}
                className={`col-span-2 first:col-span-3 nth-2:col-span-3 sm:col-span-1 sm:first:col-span-1 sm:nth-2:col-span-1 min-h-[40px] rounded-xl text-xs font-semibold border transition-colors ${
                  language === lang.code
                    ? 'bg-[#C86D51] text-white border-[#C86D51]'
                    : 'bg-[#FAF7F2] text-[#2C2A29] border-[#E5DDD0] hover:bg-[#F3EDE2]'
                }`}
              >
                {lang.nativeLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Step 1: Login / Register */}
        {!user ? (
          <form
            onSubmit={handleAuthSubmit}
            className="bg-white rounded-2xl border border-[#E5DDD0] p-5 space-y-4 shadow-sm"
          >
            <div className="flex rounded-xl bg-[#F3EDE2] p-1">
              <button
                type="button"
                onClick={() => setAuthMode('register')}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  authMode === 'register' ? 'bg-white text-[#2C2A29] shadow-sm' : 'text-[#6B6560]'
                }`}
              >
                {t.onboarding.register}
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('login')}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  authMode === 'login' ? 'bg-white text-[#2C2A29] shadow-sm' : 'text-[#6B6560]'
                }`}
              >
                {t.onboarding.login}
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#6B6560] mb-1">
                  {t.onboarding.username}
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ananya"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#C86D51]"
                />
              </div>

              {authMode === 'register' && (
                <div>
                  <label className="block text-xs font-semibold text-[#6B6560] mb-1">
                    {t.onboarding.displayName}
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ananya"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#C86D51]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#6B6560] mb-1">
                  {t.onboarding.password}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#C86D51]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-[#C86D51] hover:bg-[#B25B40] text-white font-semibold text-sm transition-colors disabled:opacity-60"
            >
              {submitting
                ? t.common.loading
                : authMode === 'register'
                  ? t.onboarding.register
                  : t.onboarding.login}
            </button>
          </form>
        ) : (
          /* Step 2: Household Setup */
          <form
            onSubmit={handleHouseholdSubmit}
            className="bg-white rounded-2xl border border-[#E5DDD0] p-5 space-y-4 shadow-sm"
          >
            <h2 className="text-lg font-bold text-[#2C2A29]">{t.onboarding.householdTitle}</h2>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSetupMode('create')}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  setupMode === 'create'
                    ? 'border-[#C86D51] bg-[#C86D51]/8'
                    : 'border-[#E5DDD0] bg-[#FAF7F2]'
                }`}
              >
                <HomeIcon className="w-4 h-4 text-[#C86D51] mb-1" />
                <p className="text-xs font-bold text-[#2C2A29]">{t.onboarding.createHousehold}</p>
              </button>
              <button
                type="button"
                onClick={() => setSetupMode('join')}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  setupMode === 'join'
                    ? 'border-[#C86D51] bg-[#C86D51]/8'
                    : 'border-[#E5DDD0] bg-[#FAF7F2]'
                }`}
              >
                <KeyRound className="w-4 h-4 text-[#C86D51] mb-1" />
                <p className="text-xs font-bold text-[#2C2A29]">{t.onboarding.joinHousehold}</p>
              </button>
            </div>

            {setupMode === 'create' ? (
              <div className="space-y-3">
                <p className="text-xs text-[#6B6560]">{t.onboarding.createHouseholdDesc}</p>
                <div>
                  <label className="block text-xs font-semibold text-[#6B6560] mb-1">
                    {t.onboarding.householdName}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={householdName}
                    onChange={(e) => setHouseholdName(e.target.value)}
                    placeholder={t.onboarding.householdName}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#C86D51]"
                  />
                </div>
                <label className="flex items-center gap-2.5 text-sm text-[#2C2A29] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isCook}
                    onChange={(e) => setIsCook(e.target.checked)}
                    className="w-4 h-4 accent-[#C86D51]"
                  />
                  <span>{t.onboarding.alsoCook}</span>
                </label>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[#6B6560]">{t.onboarding.joinHouseholdDesc}</p>
                <div>
                  <label className="block text-xs font-semibold text-[#6B6560] mb-1">
                    {t.onboarding.joiningCode}
                  </label>
                  <input
                    type="text"
                    required
                    value={joiningCode}
                    onChange={(e) => setJoiningCode(e.target.value.toUpperCase())}
                    placeholder="HRTH42"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm font-mono uppercase tracking-wider focus:outline-none focus:border-[#C86D51]"
                  />
                </div>
              </div>
            )}

            {/* Allergy Registration */}
            <div className="space-y-2 pt-2 border-t border-[#E5DDD0]">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#6B6560]">
                <ShieldAlert className="w-3.5 h-3.5 text-[#B84A39]" />
                {t.onboarding.yourAllergies}
              </label>
              <AllergySelector
                selected={allergies}
                onChange={setAllergies}
                placeholder={t.onboarding.allergyPlaceholder}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-[#C86D51] hover:bg-[#B25B40] text-white font-semibold text-sm transition-colors disabled:opacity-60"
            >
              {submitting
                ? t.common.loading
                : setupMode === 'create'
                  ? t.onboarding.createBtn
                  : t.onboarding.joinBtn}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
