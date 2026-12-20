import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { UserProfile } from '../types/pipeline';

interface HeaderProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  profile: UserProfile | null;
}

const NAV_LINKS = [
  { path: '/', label: 'Packages' },
  { path: '/order', label: 'New Order' },
  { path: '/track', label: 'Track Order' },
  { path: '/contact', label: 'Contact' },
];

export function Header({ currentPath, onNavigate, profile }: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const go = (path: string) => {
    setMobileOpen(false);
    onNavigate(path);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#222631] bg-[#0A0B0E]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => go('/')}
          className="text-base font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0 cursor-pointer"
        >
          RelayPipe
        </button>

        {/* Zone 2: Clean single-line nav links */}
        <nav className="hidden md:flex items-center gap-6" aria-label="Primary navigation">
          {NAV_LINKS.map((link) => {
            const active = currentPath === link.path;
            return (
              <button
                key={link.path}
                type="button"
                onClick={() => go(link.path)}
                className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-[#22D3EE]'
                    : 'text-slate-400 hover:text-[#F8FAFC]'
                }`}
              >
                {link.label}
              </button>
            );
          })}
          {profile?.role === 'admin' && (
            <button
              type="button"
              onClick={() => go('/admin')}
              className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentPath === '/admin'
                  ? 'text-[#22D3EE]'
                  : 'text-slate-300 hover:text-[#F8FAFC]'
              }`}
            >
              Admin
            </button>
          )}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => go(profile ? '/auth' : '/auth')}
            className="rounded-lg border border-[#222631] bg-[#111318] px-4 py-2 text-xs font-semibold text-[#F1F5F9] hover:border-slate-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {profile ? (profile.role === 'admin' ? 'Admin Account' : 'Account') : 'Sign In'}
          </button>
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="Toggle navigation menu"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#222631] bg-[#111318] text-slate-200 md:hidden cursor-pointer"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-[#222631] bg-[#0A0B0E] px-4 py-4 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {NAV_LINKS.map((link) => (
              <button
                key={link.path}
                type="button"
                onClick={() => go(link.path)}
                className={`rounded-lg px-3 py-2.5 text-left text-sm font-medium cursor-pointer ${
                  currentPath === link.path
                    ? 'bg-[#161922] text-[#22D3EE]'
                    : 'text-slate-300 hover:bg-[#111318]'
                }`}
              >
                {link.label}
              </button>
            ))}
            {profile?.role === 'admin' && (
              <button
                type="button"
                onClick={() => go('/admin')}
                className="rounded-lg px-3 py-2.5 text-left text-sm font-medium text-[#22D3EE] hover:bg-[#111318] cursor-pointer"
              >
                Admin Console
              </button>
            )}
            <button
              type="button"
              onClick={() => go('/auth')}
              className="mt-2 rounded-lg border border-[#222631] bg-[#111318] px-3 py-2.5 text-left text-sm font-semibold text-white cursor-pointer"
            >
              {profile ? 'Account' : 'Sign In'}
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
