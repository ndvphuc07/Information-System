import { useState, type FormEvent } from 'react';
import { AlertCircle, Eye, EyeOff, Loader2, ShieldBan } from 'lucide-react';
import { LanguageSelector } from '../components/LanguageSelector';
import { useLanguage } from '../i18n/LanguageContext';
import { login } from '../services/apiService';
import { ApiError, type Account } from '../types/api';

interface LoginPageProps {
  onLoginSuccess: (user: Account) => void;
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const { t } = useLanguage();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorKind, setErrorKind] = useState<'invalid' | 'disabled' | 'unavailable' | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (loading || !identifier.trim() || !password) return;
    setErrorKind(null);
    setLoading(true);
    try {
      const result = await login(identifier, password);
      onLoginSuccess(result.user);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ACCOUNT_DISABLED') {
        setErrorKind('disabled');
      } else if (err instanceof ApiError && err.code === 'INVALID_CREDENTIALS') {
        setErrorKind('invalid');
      } else {
        setErrorKind('unavailable');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col justify-between p-6 md:px-12 md:py-7 bg-slate-50 max-w-[1440px] mx-auto">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#0F2342] flex items-center justify-center text-white font-bold text-sm">
            ID
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900 leading-tight">{t.systemShort}</div>
            <div className="text-xs font-medium text-slate-500">{t.scopeBadge}</div>
          </div>
        </div>
        <LanguageSelector />
      </div>

      <div className="my-auto py-8 flex flex-col items-center">
        <div className="w-full max-w-[460px] bg-white rounded-2xl border border-slate-200 shadow-sm p-8 md:p-10">
          <div className="text-xs font-semibold text-blue-600 uppercase tracking-wide mb-2">
            {t.systemName}
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mb-6">{t.loginTitle}</h1>

          {(errorKind === 'invalid' || errorKind === 'unavailable') && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{errorKind === 'invalid' ? t.loginError : t.loginUnavailable}</span>
            </div>
          )}

          {errorKind === 'disabled' && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-sm text-amber-800"
            >
              <ShieldBan className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>{t.loginDisabled}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-identifier" className="block text-sm font-semibold text-slate-700 mb-1.5">
                {t.usernameLabel}
              </label>
              <input
                id="login-identifier"
                type="text"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={t.usernamePlaceholder}
                className={`w-full h-11 px-3.5 rounded-lg border text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 ${
                  errorKind
                    ? 'border-red-500 focus:ring-red-200'
                    : 'border-slate-300 focus:ring-blue-200'
                }`}
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-semibold text-slate-700 mb-1.5">
                {t.passwordLabel}
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.passwordPlaceholder}
                  className={`w-full h-11 pl-3.5 pr-10 rounded-lg border text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 ${
                    errorKind
                      ? 'border-red-500 focus:ring-red-200'
                      : 'border-slate-300 focus:ring-blue-200'
                  }`}
                />
                <button
                  type="button"
                  aria-label="Toggle password visibility"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !identifier.trim() || !password}
              className={`w-full h-11 mt-2 rounded-lg font-semibold text-sm text-white flex items-center justify-center gap-2 transition ${
                loading ? 'bg-blue-400 cursor-wait' : 'bg-blue-600 hover:bg-blue-700'
              } disabled:opacity-60`}
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{loading ? t.loginLoading : t.loginBtn}</span>
            </button>
          </form>
        </div>

      </div>

      <div className="h-6" />
    </div>
  );
}
