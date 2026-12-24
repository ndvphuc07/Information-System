import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { LanguageProvider } from './i18n/LanguageContext';
import { ImportsPage, ProductPage, ProductsPage, SuppliersPage } from './pages/CatalogPages';
import { ForbiddenPage } from './pages/ForbiddenPage';
import { InventoryPage } from './pages/InventoryPages';
import { canReadInventory } from './services/inventoryService';
import { EvaluationPage, ForecastPage, ScenarioPage, ScenariosPage } from './pages/ForecastPages';
import { NewTransferPage, PlanningPage, TransferDetailPage, TransfersPage } from './pages/ReplenishmentPages';
import { AccountsPage, AuditPage, DashboardPage, NotificationsPage, ReportsPage } from './pages/WorkspacePages';
import { LoginPage } from './pages/LoginPage';
import { PlanningSettingsPage } from './pages/PlanningSettingsPage';
import { getCurrentUser, logout, SESSION_EXPIRED_EVENT } from './services/apiService';
import type { Account } from './types/api';

function AppRoutes() {
  const [user, setUser] = useState<Account | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    function resetUser() {
      setUser(null);
    }

    window.addEventListener(SESSION_EXPIRED_EVENT, resetUser);
    getCurrentUser()
      .then((acc) => setUser(acc))
      .finally(() => setCheckingAuth(false));
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, resetUser);
  }, []);

  async function handleLogout() {
    await logout();
    setUser(null);
    navigate('/login');
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading...
      </div>
    );
  }

  const home = '/dashboard';

  return (
    <Routes>
      <Route
        path="/login"
        element={
          user ? (
            <Navigate to={home} replace />
          ) : (
            <LoginPage
              onLoginSuccess={(acc) => {
                setUser(acc);
                navigate(home);
              }}
            />
          )
        }
      />
      <Route
        path="/settings/planning"
        element={
          user ? (
            <PlanningSettingsPage user={user} onLogout={handleLogout} />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route path="/catalog/products" element={user ? <ProductsPage user={user} onLogout={handleLogout} /> : <Navigate to="/login" replace />} />
      <Route path="/catalog/products/:id" element={user ? <ProductPage user={user} onLogout={handleLogout} /> : <Navigate to="/login" replace />} />
      <Route path="/catalog/suppliers" element={!user ? <Navigate to="/login" replace /> :
        ['STORE_OWNER', 'INVENTORY_AND_WAREHOUSE_MANAGER'].includes(user.role) ?
          <SuppliersPage user={user} onLogout={handleLogout} /> : <ForbiddenPage user={user} onLogout={handleLogout} />} />
      <Route path="/data/imports" element={!user ? <Navigate to="/login" replace /> :
        user.role !== 'STORE_STAFF' ? <ImportsPage user={user} onLogout={handleLogout} /> : <ForbiddenPage user={user} onLogout={handleLogout} />} />
      {(['stock', 'transactions'] as const).map((mode) => (
        <Route key={mode} path={`/inventory/${mode}`} element={!user ? <Navigate to="/login" replace /> :
          canReadInventory(user.role) ? <InventoryPage key={mode} mode={mode} user={user} onLogout={handleLogout} /> :
            <ForbiddenPage user={user} onLogout={handleLogout} />} />
      ))}
      {[
        { path: '/forecast/demand', Page: ForecastPage },
        { path: '/forecast/evaluation', Page: EvaluationPage },
        { path: '/forecast/scenarios', Page: ScenariosPage },
        { path: '/forecast/scenarios/:id', Page: ScenarioPage },
      ].map(({ path, Page }) => (
        <Route key={path} path={path} element={!user ? <Navigate to="/login" replace /> :
          user.role === 'DEMAND_PLANNER' || (user.role === 'STORE_OWNER' && path !== '/forecast/demand') ?
            <Page user={user} onLogout={handleLogout} /> : <ForbiddenPage user={user} onLogout={handleLogout} />} />
      ))}
      {(['planning','risks'] as const).map(mode => (
        <Route key={mode} path={`/replenishment/${mode}`} element={!user ? <Navigate to="/login" replace /> :
          canReadInventory(user.role) && (mode === 'risks' || user.role !== 'STORE_STAFF') ?
            <PlanningPage key={mode} mode={mode} user={user} onLogout={handleLogout} /> :
            <ForbiddenPage user={user} onLogout={handleLogout} />} />
      ))}
      {[
        { path:'/replenishment/transfers', Page:TransfersPage },
        { path:'/replenishment/transfers/:id', Page:TransferDetailPage },
        { path:'/replenishment/transfers/new', Page:NewTransferPage, staffOnly:true },
      ].map(({path,Page,staffOnly})=>(
        <Route key={path} path={path} element={!user ? <Navigate to="/login" replace/> :
          canReadInventory(user.role) && (!staffOnly || user.role==='STORE_STAFF') ?
            <Page key={path} user={user} onLogout={handleLogout}/> : <ForbiddenPage user={user} onLogout={handleLogout}/>}/>
      ))}
      {[
        { path:'/dashboard', Page:DashboardPage },
        { path:'/reports', Page:ReportsPage },
        { path:'/notifications', Page:NotificationsPage },
        { path:'/administration/accounts', Page:AccountsPage, roles:['STORE_OWNER'] },
        { path:'/administration/audit', Page:AuditPage, roles:['STORE_OWNER','INVENTORY_AND_WAREHOUSE_MANAGER'] },
      ].map(({path,Page,roles})=>(
        <Route key={path} path={path} element={!user ? <Navigate to="/login" replace/> :
          !roles || roles.includes(user.role) ? <Page user={user} onLogout={handleLogout}/> :
            <ForbiddenPage user={user} onLogout={handleLogout}/>}/>
      ))}
      <Route path="*" element={<Navigate to={user ? home : '/login'} replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AppRoutes />
    </LanguageProvider>
  );
}
