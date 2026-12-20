import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

const PAGE_META = {
  '/dashboard': {
    title: 'Health Dashboard',
    subtitle: 'Longitudinal clinical analytics & lab trends',
  },
  '/reports': {
    title: 'Reports History',
    subtitle: 'Saved lab reports across hospitals and dates',
  },
  '/upload': {
    title: 'Upload Reports',
    subtitle: 'AI-powered PDF & image lab report extraction',
  },
};

function getInitials(name, email) {
  const source = (name || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function AppShell({ children }) {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const meta = PAGE_META[location.pathname] || PAGE_META['/dashboard'];
  const initials = getInitials(user?.name, user?.email);

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    const onClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const handleLogout = () => {
    logout();
    showToast('You have been logged out.', 'info');
    navigate('/login');
  };

  const handleInsightsClick = (e) => {
    e.preventDefault();
    setMobileOpen(false);
    if (location.pathname !== '/dashboard') {
      navigate('/dashboard#insights');
    } else {
      navigate('/dashboard#insights', { replace: true });
      const el = document.getElementById('insights');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const isInsightsActive = location.pathname === '/dashboard' && location.hash === '#insights';
  const isDashboardActive = location.pathname === '/dashboard' && !isInsightsActive;

  const sidebarLinkClass = (active) =>
    `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
      active
        ? 'bg-slate-800 text-white shadow-sm ring-1 ring-white/10'
        : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
    }`;

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#0F172A] text-slate-100">
      {/* Brand Header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-800/80 px-5">
        <Link to="/dashboard" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-sm shadow-emerald-500/30">
            <Activity className="h-5 w-5" />
          </span>
          <div className="leading-tight">
            <span className="block text-base font-bold tracking-tight text-white">
              Med<span className="text-emerald-400">Trend</span>
            </span>
            <span className="block text-[10px] font-medium uppercase tracking-widest text-slate-400">
              Clinical Analytics
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 space-y-1.5 px-3 py-5" aria-label="Primary">
        <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Workspace
        </p>

        <NavLink to="/dashboard" end className={sidebarLinkClass(isDashboardActive)}>
          <LayoutDashboard
            className={`h-[18px] w-[18px] shrink-0 ${
              isDashboardActive ? 'text-emerald-400' : 'text-slate-500 group-hover:text-slate-300'
            }`}
          />
          <span>Dashboard</span>
        </NavLink>

        <NavLink
          to="/reports"
          className={({ isActive }) => sidebarLinkClass(isActive)}
        >
          {({ isActive }) => (
            <>
              <FileText
                className={`h-[18px] w-[18px] shrink-0 ${
                  isActive ? 'text-emerald-400' : 'text-slate-500 group-hover:text-slate-300'
                }`}
              />
              <span>Reports History</span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/upload"
          className={({ isActive }) => sidebarLinkClass(isActive)}
        >
          {({ isActive }) => (
            <>
              <Upload
                className={`h-[18px] w-[18px] shrink-0 ${
                  isActive ? 'text-emerald-400' : 'text-slate-500 group-hover:text-slate-300'
                }`}
              />
              <span>Upload Reports</span>
            </>
          )}
        </NavLink>

        <a
          href="/dashboard#insights"
          onClick={handleInsightsClick}
          className={sidebarLinkClass(isInsightsActive)}
        >
          <Sparkles
            className={`h-[18px] w-[18px] shrink-0 ${
              isInsightsActive ? 'text-emerald-400' : 'text-slate-500 group-hover:text-slate-300'
            }`}
          />
          <span>Insights</span>
        </a>
      </nav>

      {/* Sidebar Footer */}
      <div className="border-t border-slate-800/80 p-4">
        <div className="flex items-center gap-3 rounded-xl bg-slate-800/50 px-3 py-2.5 ring-1 ring-white/5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-bold text-emerald-300 ring-1 ring-emerald-400/30">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-slate-100">
              {user?.name || 'Patient Account'}
            </p>
            <p className="truncate text-[11px] text-slate-400">{user?.email || ''}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-300"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Desktop Fixed Sidebar */}
      <aside className="print-hidden fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="print-hidden fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 w-64 shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="print-full-width flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Slim White Top Header Bar */}
        <header className="print-hidden sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between border-b border-[#E2E8F0] bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900 sm:text-base">
                {meta.title}
              </p>
              <p className="hidden truncate text-xs text-slate-500 sm:block">{meta.subtitle}</p>
            </div>
          </div>

          {/* Right User Menu */}
          <div className="relative flex items-center gap-3" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="flex items-center gap-2.5 rounded-xl border border-transparent px-2 py-1.5 transition hover:border-slate-200 hover:bg-slate-50"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white shadow-sm">
                {initials}
              </span>
              <span className="hidden text-left sm:block">
                <span className="block max-w-[140px] truncate text-sm font-semibold leading-tight text-slate-800">
                  {user?.name || 'Patient'}
                </span>
                <span className="block text-[11px] leading-tight text-slate-500">
                  Personal Health
                </span>
              </span>
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg"
              >
                <div className="border-b border-slate-100 px-4 py-2.5">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {user?.name || 'Patient'}
                  </p>
                  <p className="truncate text-xs text-slate-500">{user?.email || ''}</p>
                </div>
                <Link
                  to="/upload"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
                >
                  <Upload className="h-4 w-4 text-slate-400" />
                  Upload Reports
                </Link>
                <Link
                  to="/reports"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
                >
                  <FileText className="h-4 w-4 text-slate-400" />
                  Reports History
                </Link>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm font-medium text-rose-600 transition hover:bg-rose-50"
                >
                  <LogOut className="h-4 w-4" />
                  Logout
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Main Content Canvas */}
        <main className="print-full-width flex-1">{children}</main>
      </div>
    </div>
  );
}
