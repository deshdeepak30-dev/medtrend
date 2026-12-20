import { Activity, LogIn, UserPlus } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';

export default function Navbar() {
  const linkClass = ({ isActive }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
      isActive
        ? 'bg-emerald-50 text-emerald-700'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link to="/login" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-sm">
            <Activity className="h-5 w-5" />
          </span>
          <span className="text-lg font-bold tracking-tight text-slate-900">
            Med<span className="text-emerald-600">Trend</span>
          </span>
        </Link>

        <nav className="flex items-center gap-1.5">
          <NavLink to="/login" className={linkClass}>
            <LogIn className="h-4 w-4" />
            <span>Sign in</span>
          </NavLink>
          <NavLink to="/register" className={linkClass}>
            <UserPlus className="h-4 w-4" />
            <span>Register</span>
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
