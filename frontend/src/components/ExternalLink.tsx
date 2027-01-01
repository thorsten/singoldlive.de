import type { ReactNode } from 'react';

/**
 * Link auf eine fremde Seite: öffnet immer in einem neuen Tab, damit die Stadt mit ihrem Stand offen bleibt. Jeder Link
 * nach außen läuft über dieses Element (ExternalLink.test.tsx prüft das); Links innerhalb der Seite, tel: und mailto:
 * bleiben einfache <a>. rel="noopener": Die fremde Seite bekommt keinen Zugriff auf dieses Fenster.
 */
export function ExternalLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a className={className} href={href} target="_blank" rel="noopener">
      {children}
    </a>
  );
}
