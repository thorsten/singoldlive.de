import { Brand } from '../stage/Brand';
import { Logo } from '../stage/Logo';
import { Menu } from './Menu';

export function Header() {
  return (
    <header className="bg-hero pt-[env(safe-area-inset-top)] text-white">
      <div className="container-page flex items-center justify-between py-4">
        <a href="/" className="inline-flex min-h-11 items-center gap-2 font-display text-xl font-normal tracking-tight">
          <Logo />
          <Brand />
        </a>
        <div className="relative">
          <Menu buttonClassName="hover:bg-hero-card" />
        </div>
      </div>
    </header>
  );
}
