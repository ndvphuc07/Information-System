import { TriangleAlert, LayoutDashboard, FileBarChart, Shield, Users, ArrowLeftRight, ChartColumn, Database, History, LineChart, LogOut, Package, SlidersHorizontal, Truck, Workflow, Warehouse } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { canReadInventory } from '../services/inventoryService';
import { CATALOG_TRANSLATIONS, FORECAST_TRANSLATIONS, INVENTORY_TRANSLATIONS, REPLENISH_TRANSLATIONS, WORKSPACE_TRANSLATIONS } from '../i18n/translations';
import { useLanguage } from '../i18n/LanguageContext';
import type { Account } from '../types/api';

interface SidebarProps {
  user: Account;
  onLogout: () => void;
}

export function Sidebar({ user, onLogout }: SidebarProps) {
  const { t, lang } = useLanguage();
  const canSeeSettings = user.role === 'STORE_OWNER' || user.role === 'DEMAND_PLANNER';
  const labels = CATALOG_TRANSLATIONS[lang];
  const workspace = WORKSPACE_TRANSLATIONS[lang];
  const links = [
    { to: '/dashboard', label: workspace.dashboard, Icon: LayoutDashboard, visible: true },
    { to: '/catalog/products', label: labels.products, Icon: Package, visible: true },
    { to: '/catalog/suppliers', label: labels.suppliers, Icon: Truck, visible: ['STORE_OWNER', 'INVENTORY_AND_WAREHOUSE_MANAGER'].includes(user.role) },
    { to: '/data/imports', label: labels.imports, Icon: Database, visible: user.role !== 'STORE_STAFF' },
    { to: '/inventory/stock', label: INVENTORY_TRANSLATIONS[lang].stock, Icon: Warehouse, visible: canReadInventory(user.role) },
    { to: '/inventory/transactions', label: INVENTORY_TRANSLATIONS[lang].transactions, Icon: History, visible: canReadInventory(user.role) },
    { to: '/forecast/demand', label: FORECAST_TRANSLATIONS[lang].forecast, Icon: LineChart, visible: user.role === 'DEMAND_PLANNER' },
    { to: '/forecast/evaluation', label: FORECAST_TRANSLATIONS[lang].evaluation, Icon: ChartColumn, visible: canSeeSettings },
    { to: '/forecast/scenarios', label: FORECAST_TRANSLATIONS[lang].scenarios, Icon: Workflow, visible: canSeeSettings },
    { to: '/replenishment/planning', label: REPLENISH_TRANSLATIONS[lang].planning, Icon: ChartColumn, visible: canReadInventory(user.role) && user.role !== 'STORE_STAFF' },
    { to: '/replenishment/risks', label: REPLENISH_TRANSLATIONS[lang].risks, Icon: TriangleAlert, visible: canReadInventory(user.role) },
    { to: '/replenishment/transfers', label: REPLENISH_TRANSLATIONS[lang].transfers, Icon: ArrowLeftRight, visible: canReadInventory(user.role) },
    { to: '/reports', label: workspace.reports, Icon: FileBarChart, visible: true },
    { to: '/administration/accounts', label: workspace.accounts, Icon: Users, visible: user.role === 'STORE_OWNER' },
    { to: '/administration/audit', label: workspace.audit, Icon: Shield, visible: ['STORE_OWNER','INVENTORY_AND_WAREHOUSE_MANAGER'].includes(user.role) },
    { to: '/settings/planning', label: t.navSettings, Icon: SlidersHorizontal, visible: canSeeSettings },
  ];
  const roleInfo = t.roleLabels[user.role];

  return (
    <aside className="w-full md:w-[260px] shrink-0 bg-[#0F2342] text-white flex flex-col justify-between p-5">
      <div>
        <div className="flex items-center gap-3 pb-6 border-b border-[#17335E]">
          <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center font-bold text-sm text-white">
            ID
          </div>
          <div>
            <div className="text-sm font-bold leading-tight">{t.systemShort}</div>
            <div className="text-[11px] text-slate-400">S01 · W01</div>
          </div>
        </div>

        <nav className="mt-6 space-y-1.5">
          {links.filter((item) => item.visible).map(({ to, label, Icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) =>
              `w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-semibold transition
              ${isActive ? 'bg-[#1E4278] text-white' : 'text-slate-300 hover:bg-[#17335E]'}`
            }>
              <Icon className="w-4 h-4 text-blue-300 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="pt-5 mt-6 border-t border-[#17335E] space-y-3">
        <div>
          <div className="text-sm font-semibold text-white truncate">{roleInfo.title}</div>
          <div className="text-xs text-slate-400 truncate">{roleInfo.sub}</div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full h-9 rounded-lg bg-[#17335E] hover:bg-[#1E4278] text-slate-200 text-xs font-medium flex items-center justify-center gap-2 transition"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{t.navLogout}</span>
        </button>
      </div>
    </aside>
  );
}
