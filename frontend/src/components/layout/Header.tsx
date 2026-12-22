import { Logo } from '../stage/Logo';

export function Header() {
  return (
    <header className="bg-hero pt-[env(safe-area-inset-top)] text-white">
      <div className="container-page flex items-center py-4">
        <a href="/" className="inline-flex min-h-11 items-center gap-2 font-display text-xl font-bold tracking-tight">
          <Logo />
          Singoldlive
        </a>
      </div>
    </header>
  );
}
