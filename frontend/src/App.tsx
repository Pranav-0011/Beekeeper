import React, { lazy, Suspense, useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { LandingPage } from './pages/LandingPage';
import { PublicVerifyPage } from './pages/PublicVerifyPage';
import { AuthPage } from './pages/AuthPage';
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const BeekeeperDashboard = lazy(() => import('./pages/BeekeeperDashboard').then((m) => ({ default: m.BeekeeperDashboard })));
const ProcessorDashboard = lazy(() => import('./pages/ProcessorDashboard').then((m) => ({ default: m.ProcessorDashboard })));
const DistributorDashboard = lazy(() => import('./pages/DistributorDashboard').then((m) => ({ default: m.DistributorDashboard })));
const IoTDashboard = lazy(() => import('./pages/IoTDashboard').then((m) => ({ default: m.IoTDashboard })));
const CustomerPortal = lazy(() => import('./pages/CustomerPortal').then((m) => ({ default: m.CustomerPortal })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
import { Lock, ShieldAlert, ArrowLeft, LogIn } from 'lucide-react';
import { UserRole } from './types';

const PROTECTED_ROUTES: Record<string, UserRole[]> = {
  admin: ['admin'],
  beekeeper: ['beekeeper', 'admin'],
  processor: ['processor', 'admin'],
  distributor: ['distributor', 'admin'],
  profile: ['admin', 'beekeeper', 'processor', 'distributor', 'customer', 'guest'],
  customer: ['admin', 'beekeeper', 'processor', 'distributor', 'customer', 'guest'],
  iot: ['admin', 'beekeeper', 'processor', 'distributor', 'customer', 'guest'],
  reports: ['admin', 'beekeeper', 'processor', 'distributor', 'customer', 'guest'],
};

const ROUTE_TO_PATH: Record<string, string> = {
  landing: '/',
  customer: '/honey',
  profile: '/profile',
  admin: '/admin',
  beekeeper: '/beekeeper',
  processor: '/processor',
  distributor: '/distributor',
  iot: '/iot',
  reports: '/reports',
};

function parseRouteFromPath(pathname: string): { view: string; authMode?: 'login' | 'register'; verifyId?: string } {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path.startsWith('/verify/')) {
    const id = path.replace('/verify/', '').trim();
    return { view: 'verify-public', verifyId: id || 'HNY-2026-0001' };
  }
  if (path === '/login') return { view: 'auth', authMode: 'login' };
  if (path === '/register') return { view: 'auth', authMode: 'register' };
  if (path === '/honey') return { view: 'customer' };
  if (path === '/profile') return { view: 'profile' };
  if (path === '/admin') return { view: 'admin' };
  if (path === '/beekeeper') return { view: 'beekeeper' };
  if (path === '/processor') return { view: 'processor' };
  if (path === '/distributor') return { view: 'distributor' };
  if (path === '/iot') return { view: 'iot' };
  if (path === '/reports') return { view: 'reports' };
  return { view: 'landing' };
}

const AppContent: React.FC = () => {
  const { user, isLoading } = useAuth();
  const initialRoute = parseRouteFromPath(window.location.pathname);

  const [currentView, setCurrentView] = useState<string>(initialRoute.view);
  const [authMode, setAuthMode] = useState<'login' | 'register'>(initialRoute.authMode || 'login');
  const [verifyBatchId, setVerifyBatchId] = useState<string>(initialRoute.verifyId || 'HNY-2026-0001');
  const [catalogVariety, setCatalogVariety] = useState<string>('');
  const [qrTriggerCount, setQrTriggerCount] = useState<number>(0);

  // Sync browser back/forward navigation cleanly
  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseRouteFromPath(window.location.pathname);
      setCurrentView(parsed.view);
      if (parsed.authMode) setAuthMode(parsed.authMode);
      if (parsed.verifyId) setVerifyBatchId(parsed.verifyId);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Redirect unauthenticated users away from protected routes, and keep logged-in users out of login/register
  useEffect(() => {
    if (isLoading) return;

    if (!user && PROTECTED_ROUTES[currentView]) {
      setCurrentView('auth');
      setAuthMode('login');
      window.history.replaceState({}, '', '/login');
      return;
    }

    if (user && currentView === 'auth') {
      const target =
        user.role === 'guest' || user.role === 'customer' ? 'customer' : user.role;
      setCurrentView(target);
      window.history.replaceState({}, '', ROUTE_TO_PATH[target] || '/');
    }
  }, [user, isLoading, currentView]);

  const handleNavigate = (view: string, param?: string) => {
    // Prevent already signed-in users from landing back on Sign In / Register
    if (view === 'auth' && user) {
      const target = user.role === 'guest' || user.role === 'customer' ? 'customer' : user.role;
      setCurrentView(target);
      window.history.pushState({}, '', ROUTE_TO_PATH[target] || '/');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (view === 'verify-public' && param) {
      setVerifyBatchId(param);
      window.history.pushState({}, '', `/verify/${param}`);
    } else if (view === 'auth') {
      const mode = param === 'register' ? 'register' : 'login';
      setAuthMode(mode);
      window.history.pushState({}, '', mode === 'register' ? '/register' : '/login');
    } else {
      const targetPath = ROUTE_TO_PATH[view] || '/';
      window.history.pushState({}, '', targetPath);
    }

    if (view === 'customer') {
      setCatalogVariety(param || '');
    }

    setCurrentView(view);

    if (view === 'landing' && param) {
      if (param === 'scan-qr') {
        setQrTriggerCount((count) => count + 1);
      }
      setTimeout(() => {
        const targetId = param === 'scan-qr' ? 'verify-section' : param;
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
      return;
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderProtectedView = (viewName: string, allowedRoles: UserRole[], component: React.ReactNode) => {
    if (isLoading) {
      return (
        <div className="min-h-[60vh] flex items-center justify-center p-8 text-xs text-sage-600">
          Verifying session permissions...
        </div>
      );
    }

    if (!user) {
      return (
        <div className="max-w-lg mx-auto my-20 px-4">
          <div className="bg-white rounded-3xl p-8 border border-sage-200 shadow-premium text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-forest-900/10 text-forest-900 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>
            <h2 className="font-serif text-2xl font-bold text-forest-900">Sign In Required</h2>
            <p className="text-xs text-charcoal-700 leading-relaxed">
              This portal is protected. Please sign in with an authorized account to access{' '}
              <span className="font-semibold capitalize">{viewName}</span>.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <button
                onClick={() => handleNavigate('auth', 'login')}
                className="hc-btn-primary px-6 py-2.5"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In</span>
              </button>
              <button
                onClick={() => handleNavigate('landing')}
                className="hc-btn-secondary px-6 py-2.5"
              >
                Return Home
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (!allowedRoles.includes(user.role)) {
      return (
        <div className="max-w-lg mx-auto my-20 px-4">
          <div className="bg-white rounded-3xl p-8 border border-[#ECC3BD] shadow-premium text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#FDF2F0] text-[#9F2D20] flex items-center justify-center mx-auto">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h2 className="font-serif text-2xl font-bold text-forest-900">Access Restricted</h2>
            <p className="text-xs text-charcoal-700 leading-relaxed">
              Your account role (<span className="font-bold uppercase">{user.role}</span>) does not have permission to access the{' '}
              <span className="font-semibold capitalize">{viewName}</span> portal.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <button
                onClick={() => handleNavigate(user.role === 'guest' || user.role === 'customer' ? 'customer' : user.role)}
                className="hc-btn-primary px-6 py-2.5"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Go to My Portal</span>
              </button>
              <button
                onClick={() => handleNavigate('landing')}
                className="hc-btn-secondary px-6 py-2.5"
              >
                Return Home
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (viewName !== 'profile' && ['beekeeper', 'processor', 'distributor'].includes(user.role) && !user.is_approved) {
      return (
        <div className="max-w-lg mx-auto my-20 px-4">
          <div className="bg-white rounded-3xl p-8 border border-[#F3E2BA] shadow-premium text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#FDF9F0] text-[#B67B17] flex items-center justify-center mx-auto">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h2 className="font-serif text-2xl font-bold text-forest-900">Account Pending Approval</h2>
            <p className="text-xs text-charcoal-700 leading-relaxed">
              Your <span className="font-bold uppercase">{user.role}</span> account ({user.email}) is registered and awaiting administrator verification before you can access the {viewName} dashboard.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <button
                onClick={() => handleNavigate('profile')}
                className="hc-btn-primary px-6 py-2.5"
              >
                View My Profile
              </button>
              <button
                onClick={() => handleNavigate('landing')}
                className="hc-btn-secondary px-6 py-2.5"
              >
                Return Home
              </button>
            </div>
          </div>
        </div>
      );
    }

    return <>{component}</>;
  };

  return (
    <div className="min-h-screen flex flex-col bg-cream-100 text-charcoal-800 antialiased selection:bg-honey-200 selection:text-forest-900">
      {currentView !== 'auth' && <Navbar currentView={currentView} onNavigate={handleNavigate} />}

      <main className="flex-1">
        <Suspense
          fallback={
            <div className="min-h-[55vh] flex items-center justify-center p-8">
              <div className="hc-surface px-5 py-4 text-xs font-semibold text-[#5E6661] flex items-center gap-3">
                <span className="w-4 h-4 rounded-full border-2 border-[#E5E3DC] border-t-[#C98A1A] animate-spin" />
                Loading HiveTrace
              </div>
            </div>
          }
        >
          {currentView === 'landing' && (
            <LandingPage onNavigate={handleNavigate} scannerTrigger={qrTriggerCount} />
          )}
          {currentView === 'verify-public' && (
            <PublicVerifyPage batchId={verifyBatchId} onNavigate={handleNavigate} />
          )}
          {currentView === 'auth' && <AuthPage onNavigate={handleNavigate} initialMode={authMode} />}
          {currentView === 'profile' &&
            renderProtectedView('profile', PROTECTED_ROUTES.profile, <ProfilePage onNavigate={handleNavigate} />)}
          {currentView === 'admin' &&
            renderProtectedView('admin', PROTECTED_ROUTES.admin, <AdminDashboard onNavigate={handleNavigate} />)}
          {currentView === 'beekeeper' &&
            renderProtectedView('beekeeper', PROTECTED_ROUTES.beekeeper, <BeekeeperDashboard onNavigate={handleNavigate} />)}
          {currentView === 'processor' &&
            renderProtectedView('processor', PROTECTED_ROUTES.processor, <ProcessorDashboard onNavigate={handleNavigate} />)}
          {currentView === 'distributor' &&
            renderProtectedView('distributor', PROTECTED_ROUTES.distributor, <DistributorDashboard onNavigate={handleNavigate} />)}
          {currentView === 'iot' &&
            renderProtectedView('iot', PROTECTED_ROUTES.iot, <IoTDashboard onNavigate={handleNavigate} />)}
          {currentView === 'customer' &&
            renderProtectedView(
              'customer',
              PROTECTED_ROUTES.customer,
              <CustomerPortal onNavigate={handleNavigate} initialVariety={catalogVariety} />
            )}
          {currentView === 'reports' &&
            renderProtectedView('reports', PROTECTED_ROUTES.reports, <ReportsPage onNavigate={handleNavigate} />)}
        </Suspense>
      </main>

      {currentView !== 'auth' && <Footer onNavigate={handleNavigate} />}
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
