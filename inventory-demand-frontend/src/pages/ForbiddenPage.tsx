import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { AppLayout } from '../components/AppLayout';
import { useLanguage } from '../i18n/LanguageContext';
import type { Account } from '../types/api';

interface ForbiddenPageProps {
  user: Account;
  onLogout: () => void;
}

export function ForbiddenPage({ user, onLogout }: ForbiddenPageProps) {
  const { t } = useLanguage();
  const navigate = useNavigate();

  return (
    <AppLayout user={user} onLogout={onLogout}>
      <div className="h-full flex items-center justify-center py-12">
        <div className="max-w-lg w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-50 border border-red-200 text-xs font-bold text-red-700">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>{t.forbiddenCode}</span>
          </span>
          <h1 className="text-xl font-bold text-slate-900 mt-4">{t.forbiddenTitle}</h1>
          <p className="text-sm text-slate-600 mt-2 mb-6">{t.forbiddenDesc}</p>
          <button
            type="button"
            onClick={() => {
              onLogout();
              navigate('/login');
            }}
            className="inline-flex items-center justify-center gap-2 px-5 h-11 rounded-lg bg-[#0F2342] hover:bg-[#17335E] text-white text-sm font-semibold transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t.forbiddenBtn}</span>
          </button>
        </div>
      </div>
    </AppLayout>
  );
}
