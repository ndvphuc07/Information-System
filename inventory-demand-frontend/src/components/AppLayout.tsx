import React from 'react';
import type { Account } from '../types/api';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

interface AppLayoutProps {
  user: Account;
  onLogout: () => void;
  children: React.ReactNode;
}

export function AppLayout({ user, onLogout, children }: AppLayoutProps) {
  return (
    <div className="min-h-screen w-full flex flex-col md:flex-row bg-slate-50">
      <Sidebar user={user} onLogout={onLogout} />
      <div className="flex-1 flex flex-col min-w-0">
        <Header user={user} />
        <main className="flex-1 p-6 md:p-9">{children}</main>
      </div>
    </div>
  );
}
