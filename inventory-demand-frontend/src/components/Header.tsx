import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, MapPin } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type { Account } from '../types/api';
import { WORKSPACE_TRANSLATIONS } from '../i18n/translations';
import { getNotifications, noticesUpdated } from '../services/workspaceService';
import { LanguageSelector } from './LanguageSelector';

interface HeaderProps {
  user: Account;
}

export function Header({ user }: HeaderProps) {
  const { t, lang } = useLanguage();
  const labels = WORKSPACE_TRANSLATIONS[lang];
  const [unread,setUnread] = useState(0);
  useEffect(() => {
    let active = true;
    function load(){
      if(document.visibilityState === 'hidden') return;
      getNotifications(1,true).then(result=>{ if(active) setUnread(result.unread); },()=>{});
    }
    load();
    window.addEventListener(noticesUpdated,load);
    document.addEventListener('visibilitychange',load);
    return ()=>{
      active=false;
      window.removeEventListener(noticesUpdated,load);
      document.removeEventListener('visibilitychange',load);
    };
  },[user.userId]);
  const roleInfo = t.roleLabels[user.role];

  return (
    <header className="h-[72px] bg-white border-b border-slate-200 px-6 md:px-8 flex items-center justify-between gap-4 shrink-0">
      <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
        <MapPin className="w-3.5 h-3.5 text-slate-500" />
        <span>{t.scopeBadge}</span>
      </div>

      <div className="flex items-center gap-3">
        <span className="hidden sm:inline-flex items-center px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold">
          {roleInfo.title}
        </span>
        <Link to="/notifications" aria-label={labels.notifications} title={labels.notifications}
          className="relative rounded-lg p-2 text-slate-700 hover:bg-slate-100">
          <Bell className="h-5 w-5" aria-hidden="true"/>
          {unread>0&&<span aria-hidden="true" className="absolute -right-1 -top-1 rounded-full bg-blue-700 px-1.5 text-[10px] font-bold text-white">
            {unread>99?'99+':new Intl.NumberFormat(lang).format(unread)}
          </span>}
        </Link>
        <LanguageSelector />
      </div>
    </header>
  );
}
