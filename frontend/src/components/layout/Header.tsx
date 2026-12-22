export function Header() {
  return (
    <header className="bg-hero pt-[env(safe-area-inset-top)] text-white">
      <div className="container-page flex items-center py-4">
        <a href="/" className="inline-flex min-h-11 items-center gap-2 font-display text-xl font-bold tracking-tight">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" className="text-sun">
            <rect x="1" y="9" width="5" height="8" fill="currentColor" />
            <path d="M7 17V6l4-4 4 4v11z" fill="currentColor" />
          </svg>
          Singoldlive
        </a>
      </div>
    </header>
  );
}
