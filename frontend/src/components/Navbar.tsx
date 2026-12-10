import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Hexagon,
  Bell,
  User as UserIcon,
  LogOut,
  Menu,
  X,
  ArrowRight,
} from 'lucide-react';
import { getBackendResourceUrl, notifApi } from '../api/client';

interface NavbarProps {
  currentView: string;
  onNavigate: (view: string, param?: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ currentView, onNavigate }) => {
  const { user, logout } = useAuth();
  const headerRef = useRef<HTMLElement | null>(null);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const fetchNotifs = async () => {
    if (!user) return;
    try {
      const data = await notifApi.getNotifications();
      setNotifications(data);
      setUnreadCount(data.filter((n: any) => !n.is_read).length);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchNotifs();
    const interval = setInterval(fetchNotifs, 15000);
    return () => clearInterval(interval);
  }, [user]);

  const markAllRead = async () => {
    for (const n of notifications.filter((x) => !x.is_read)) {
      await notifApi.markRead(n.id);
    }
    fetchNotifs();
  };

  const handleLogout = () => {
    logout();
    setMobileMenuOpen(false);
    setNotifOpen(false);
    if (['admin', 'beekeeper', 'processor', 'distributor', 'profile', 'customer', 'iot', 'reports'].includes(currentView)) {
      onNavigate('landing');
    }
  };

  const getDashboardViewForRole = (role: string) => {
    if (role === 'guest' || role === 'customer') return 'customer';
    return role;
  };

  const isBusinessRole = Boolean(user && ['beekeeper', 'processor', 'distributor', 'admin'].includes(user.role));

  const navigateAndClose = (view: string, param?: string) => {
    setMobileMenuOpen(false);
    setNotifOpen(false);
    onNavigate(view, param);
  };

  const navLinkClass = (isActive: boolean) =>
    `ht-nav-link ${isActive ? 'is-active' : ''}`;

  return (
    <header
      ref={headerRef}
      className="ht-header sticky top-0 z-50 border-b border-[#E5E3DC] text-[#18241E]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="ht-header-row flex items-center justify-between h-16 gap-4">
          {/* LEFT: Clean Brand Logo */}
          <button
            type="button"
            onClick={() => navigateAndClose('landing')}
            className="flex items-center space-x-2.5 cursor-pointer group flex-shrink-0"
          >
            <div className="ht-brand-mark w-8 h-8 rounded-lg bg-[#FDF9F0] border border-[#F3E2BA] flex items-center justify-center group-hover:border-[#D19428] transition-colors">
              <Hexagon className="w-4 h-4 text-[#D19428] fill-[#D19428]/20" />
            </div>
            <span className="font-serif text-lg font-bold tracking-tight text-[#18241E]">
              Honey <span className="text-[#B67B17] font-semibold">Chain</span>
            </span>
          </button>

          {/* CENTER: Public navigation and signed-in tools */}
          <nav
            className="ht-nav hidden md:flex items-center space-x-1"
            aria-label="Main Navigation"
          >
            <button
              type="button"
              onClick={() => navigateAndClose('landing')}
              className={navLinkClass(currentView === 'landing')}
            >
              Home
            </button>

            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => navigateAndClose('customer', '')}
                  className={navLinkClass(currentView === 'customer')}
                >
                  Honey
                </button>
                <button
                  type="button"
                  onClick={() => navigateAndClose('verify-public', 'HNY-2026-0001')}
                  className={navLinkClass(currentView === 'verify-public')}
                >
                  Verify
                </button>
                <button
                  type="button"
                  onClick={() => navigateAndClose('reports')}
                  className={navLinkClass(currentView === 'reports')}
                >
                  Reports
                </button>
                {isBusinessRole && (
                  <button
                    type="button"
                    onClick={() => navigateAndClose(getDashboardViewForRole(user.role))}
                    className={navLinkClass(['beekeeper', 'processor', 'distributor', 'admin'].includes(currentView))}
                  >
                    Dashboard
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => navigateAndClose('landing', 'collection')}
                  className={navLinkClass(false)}
                >
                  Honey
                </button>
                <button
                  type="button"
                  onClick={() => navigateAndClose('landing', 'verify-section')}
                  className={navLinkClass(currentView === 'verify-public')}
                >
                  Verify Batch
                </button>
                <button
                  type="button"
                  onClick={() => navigateAndClose('landing', 'traceability')}
                  className={navLinkClass(false)}
                >
                  How It Works
                </button>
                <button
                  type="button"
                  onClick={() => navigateAndClose('landing', 'about')}
                  className={navLinkClass(false)}
                >
                  About
                </button>
              </>
            )}
          </nav>

          {/* RIGHT: Account Chip / Sign In CTA */}
          <div className="flex items-center space-x-2">
            {user && (
              <div className="relative hidden sm:block">
                <button
                  onClick={() => setNotifOpen(!notifOpen)}
                  className="p-2 rounded-lg text-[#5E6661] hover:text-[#18241E] hover:bg-[#F3F1EC] relative transition-colors cursor-pointer"
                  title="Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#D19428]" />
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-2xl bg-white shadow-xl border border-[#E5E3DC] py-2 z-50">
                    <div className="flex items-center justify-between px-4 py-2 border-b border-[#F3F1EC]">
                      <span className="text-xs font-bold text-[#18241E]">Notifications ({unreadCount})</span>
                      {unreadCount > 0 && (
                        <button onClick={markAllRead} className="text-[11px] text-[#B67B17] hover:underline">
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-[#F3F1EC]">
                      {notifications.length === 0 ? (
                        <p className="p-4 text-xs text-center text-[#707872]">No notifications.</p>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            onClick={async () => {
                              await notifApi.markRead(n.id);
                              fetchNotifs();
                              if (n.link) {
                                if (n.link.startsWith('/verify/')) {
                                  navigateAndClose('verify-public', n.link.replace('/verify/', ''));
                                } else {
                                  navigateAndClose(n.link.replace(/^\//, ''));
                                }
                              }
                            }}
                            className={`p-3 text-xs cursor-pointer hover:bg-[#FAF9F6] ${!n.is_read ? 'bg-[#FDF9F0]/60' : ''}`}
                          >
                            <div className="flex items-center justify-between mb-0.5">
                              <span className="font-semibold text-[#18241E]">{n.title}</span>
                              <span className="text-[10px] text-[#707872]">{n.created_at}</span>
                            </div>
                            <p className="text-[#5E6661] text-[11px]">{n.message}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {user ? (
              <div className="flex items-center space-x-1.5">
                <button
                  onClick={() => navigateAndClose('profile')}
                  className={`inline-flex items-center space-x-2 pl-1.5 pr-3 py-1 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
                    currentView === 'profile'
                      ? 'bg-[#18241E] text-white border-[#18241E]'
                      : 'bg-[#FAF9F6] text-[#18241E] border-[#E5E3DC] hover:border-[#D19428]'
                  }`}
                  title="Open Profile"
                >
                  <span className="w-6 h-6 rounded-full overflow-hidden bg-[#FDF9F0] border border-[#F3E2BA] flex items-center justify-center flex-shrink-0">
                    {user.avatar_url ? (
                      <img src={getBackendResourceUrl(user.avatar_url)} alt={user.full_name} className="w-full h-full object-cover" />
                    ) : (
                      <UserIcon className="w-3.5 h-3.5 text-[#B67B17]" />
                    )}
                  </span>
                  <span className="hidden sm:inline max-w-[100px] truncate">{user.full_name}</span>
                  <span
                    className={`hidden md:inline text-[10px] uppercase font-semibold px-1.5 py-0.2 rounded ${
                      currentView === 'profile' ? 'text-[#E2AB46]' : 'text-[#B67B17]'
                    }`}
                  >
                    {user.role}
                  </span>
                </button>
                <button
                  onClick={handleLogout}
                  className="p-2 rounded-lg text-[#707872] hover:text-[#991B1B] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                  title="Sign out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => navigateAndClose('auth', 'login')}
                className="ht-signin"
                title="Sign in or create an account"
                aria-label="Sign in"
              >
                <span>Sign in</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {/* Mobile Hamburger */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle mobile menu"
              className="md:hidden p-2 rounded-lg text-[#18241E] hover:bg-[#F3F1EC] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Simple Mobile Menu */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-white border-t border-[#E5E3DC] px-4 py-3 space-y-1 text-sm">
          <button
            type="button"
            onClick={() => navigateAndClose('landing')}
            className="w-full text-left px-3 py-2 rounded-lg font-medium text-[#18241E] hover:bg-[#FAF9F6]"
          >
            Home
          </button>

          {user ? (
            <>
              <button
                type="button"
                onClick={() => navigateAndClose('customer', '')}
                className="w-full text-left px-3 py-2 rounded-lg font-medium text-[#18241E] hover:bg-[#FAF9F6]"
              >
                Honey Catalog
              </button>
              <button
                type="button"
                onClick={() => navigateAndClose('verify-public', 'HNY-2026-0001')}
                className="w-full text-left px-3 py-2 rounded-lg font-medium text-[#18241E] hover:bg-[#FAF9F6]"
              >
                Verify Batch
              </button>
              <button
                type="button"
                onClick={() => navigateAndClose('reports')}
                className="w-full text-left px-3 py-2 rounded-lg font-medium text-[#18241E] hover:bg-[#FAF9F6]"
              >
                Reports
              </button>
              {isBusinessRole && (
                <button
                  type="button"
                  onClick={() => navigateAndClose(getDashboardViewForRole(user.role))}
                  className="w-full text-left px-3 py-2 rounded-lg font-medium text-[#18241E] hover:bg-[#FAF9F6]"
                >
                  Dashboard
                </button>
              )}
              <button
                type="button"
                onClick={() => navigateAndClose('profile')}
                className="w-full text-left px-3 py-2 rounded-lg font-medium text-[#18241E] hover:bg-[#FAF9F6]"
              >
                My Profile
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => navigateAndClose('landing', 'collection')}
                className="w-full text-left px-3 py-2 rounded-lg font-medium text-[#18241E] hover:bg-[#FAF9F6]"
              >
                Honey Catalog
              </button>
              <button
                type="button"
                onClick={() => navigateAndClose('landing', 'verify-section')}
                className="w-full text-left px-3 py-2 rounded-lg font-medium text-[#18241E] hover:bg-[#FAF9F6]"
              >
                Verify Batch
              </button>
              <button
                type="button"
                onClick={() => navigateAndClose('landing', 'traceability')}
                className="w-full text-left px-3 py-2 rounded-lg font-medium text-[#18241E] hover:bg-[#FAF9F6]"
              >
                How It Works
              </button>
              <button
                type="button"
                onClick={() => navigateAndClose('landing', 'about')}
                className="w-full text-left px-3 py-2 rounded-lg font-medium text-[#18241E] hover:bg-[#FAF9F6]"
              >
                About
              </button>
              <button
                type="button"
                onClick={() => navigateAndClose('auth', 'login')}
                className="w-full text-left px-3 py-2 rounded-lg font-semibold text-[#B67B17] hover:bg-[#FAF9F6]"
              >
                Sign In / Get Started
              </button>
            </>
          )}
        </div>
      )}
    </header>
  );
};
