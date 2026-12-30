interface FooterProps {
  onNavigate: (path: string) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="border-t border-[#222631] bg-[#0A0B0E]">
      <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-4 sm:px-6 py-8 text-xs text-slate-500">
        <div>
          <span className="font-semibold text-slate-300">RelayPipe</span>
          <span className="mx-2 text-slate-700" aria-hidden="true">·</span>
          <span>Automated scraper &amp; data pipeline delivery</span>
        </div>

        <nav className="flex flex-wrap items-center gap-5" aria-label="Footer navigation">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="hover:text-slate-200 transition-colors cursor-pointer"
          >
            Packages
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/order')}
            className="hover:text-slate-200 transition-colors cursor-pointer"
          >
            Start Order
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/track')}
            className="hover:text-slate-200 transition-colors cursor-pointer"
          >
            Track Order
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/contact')}
            className="hover:text-slate-200 transition-colors cursor-pointer"
          >
            Contact
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/admin')}
            className="hover:text-slate-200 transition-colors cursor-pointer"
          >
            Admin
          </button>
        </nav>
      </div>
    </footer>
  );
}
