import React from 'react';
import { Globe, LogOut, User as UserIcon } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SUPPORTED_LANGUAGES } from '../i18n';

export const SettingsPage: React.FC = () => {
  const { user, household, allergies, language, setLanguage, logout, t } = useApp();

  const [changing, setChanging] = React.useState(false);
  const handleLogout = async () => {
    if (!window.confirm(t.call.logout)) return;
    await logout();
  };

  const roleLabel =
    user?.role === 'admin' && user?.isCook
      ? t.roles.adminAndCook
      : user?.role
        ? t.roles[user.role]
        : '';

  return (
    <div className="space-y-5 max-w-xl">
      <header>
        <h1 className="text-2xl font-bold text-[#2C2A29]">{t.settings.title}</h1>
      </header>
      {window.self === window.top && <a href="/mobile.html" className="hidden md:inline-flex rounded-xl border border-[#E5DDD0] bg-white px-4 py-3 text-sm font-semibold">{t.call.preview}</a>}

      {/* Account Info */}
      <section className="bg-white rounded-2xl border border-[#E5DDD0] p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#2C2A29]">
          <UserIcon className="w-4 h-4 text-[#C86D51]" />
          <h2>{t.settings.accountInfo}</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm pt-1">
          <div className="bg-[#FAF7F2] rounded-xl p-3 border border-[#E5DDD0]">
            <p className="text-xs text-[#6B6560]">{t.onboarding.displayName}</p>
            <p className="font-semibold text-[#2C2A29]">{user?.displayName}</p>
          </div>
          <div className="bg-[#FAF7F2] rounded-xl p-3 border border-[#E5DDD0]">
            <p className="text-xs text-[#6B6560]">{t.onboarding.username}</p>
            <p className="font-semibold text-[#2C2A29] break-all">@{user?.username}</p>
          </div>
          <div className="bg-[#FAF7F2] rounded-xl p-3 border border-[#E5DDD0]">
            <p className="text-xs text-[#6B6560]">{t.people.changeRole}</p>
            <p className="font-semibold text-[#2C2A29]">{roleLabel}</p>
          </div>
          <div className="bg-[#FAF7F2] rounded-xl p-3 border border-[#E5DDD0]">
            <p className="text-xs text-[#6B6560]">{t.call.household}</p>
            <p className="font-semibold text-[#2C2A29]">{household?.name || '—'}</p>
          </div>
        </div>

        {allergies.length > 0 && (
          <p className="text-xs text-[#6B6560]">
            {t.people.allergiesLabel}:{' '}
            <strong className="text-[#B84A39]">{allergies.join(', ')}</strong>
          </p>
        )}
      </section>

      {/* Language Selection */}
      <section className="bg-white rounded-2xl border border-[#E5DDD0] p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#2C2A29]">
          <Globe className="w-4 h-4 text-[#C86D51]" />
          <h2>{t.settings.language}</h2>
        </div>
        <div className="grid grid-cols-6 gap-2 sm:grid-cols-5">
          {SUPPORTED_LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              type="button"
              lang={lang.code} aria-pressed={language === lang.code}
              disabled={changing}
              onClick={async () => {
                setChanging(true);
                try { await setLanguage(lang.code); } finally { setChanging(false); }
              }}
              className={`col-span-2 first:col-span-3 nth-2:col-span-3 sm:col-span-1 sm:first:col-span-1 sm:nth-2:col-span-1 min-h-[44px] rounded-xl text-xs font-semibold border transition-colors ${
                language === lang.code
                  ? 'bg-[#C86D51] text-white border-[#C86D51]'
                  : 'bg-[#FAF7F2] text-[#2C2A29] border-[#E5DDD0] hover:bg-[#F3EDE2]'
              }`}
            >
              {lang.nativeLabel}
            </button>
          ))}
        </div>
      </section>

      {/* Logout */}
      <button
        type="button"
        onClick={handleLogout}
        className="w-full min-h-[48px] rounded-xl bg-[#FCECE9] hover:bg-[#F7DCD7] text-[#B84A39] border border-[#E8BEB6] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
      >
        <LogOut className="w-4 h-4" />
        {t.settings.logout}
      </button>
    </div>
  );
};
