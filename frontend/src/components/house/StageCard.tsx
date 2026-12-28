import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';

const ICON = 'grid size-11 shrink-0 place-items-center rounded-full hover:bg-panel-raise';

/** Pfeil zurück, wie im Entwurf */
export function BackIcon({ size = 22 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 5l-7 7 7 7" />
    </svg>
  );
}

/**
 * Hülle jeder Karte über der Stadt: Haus, Ort, Ladesäule und Weg (docs/DESIGN.md, Hauskarte). Am Desktop eine Tafel
 * unter dem Kopf, am Telefon ein Blatt von unten (höchstens 45 % der Bildhöhe, darüber scrollt der Inhalt). Schließen
 * mit ×, Escape (onEscape: eine Stufe zurück) und am Telefon mit Wischen nach unten; der Griff ist nur Zierde.
 * Beim Öffnen liegt der Fokus auf der Überschrift, beim Schließen wieder auf dem Auslöser. Steht am Desktop das Band
 * einer Wetterwarnung über der Karte, ist sie um dessen Höhe niedriger (--band-space, pages/HomePage.tsx).
 */
export function StageCard({
  label,
  title,
  subtitle = null,
  onClose,
  onEscape = onClose,
  onBack = null,
  backLabel = 'Zurück zum Haus',
  actions = null,
  closeLabel,
  footer = null,
  tall = false,
  children,
  cardRef,
}: {
  /** Lange Karte (Liste der Orte): am Desktop nur bis über die Werte, darunter rollt der Inhalt */
  tall?: boolean;
  /** Name der Region für Screenreader */
  label: string;
  /** Inhalt der Überschrift (h2); ein Knopf darin bleibt bedienbar */
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  onEscape?: () => void;
  /** Nur am Telefon: Pfeil zurück vor der Überschrift (am Desktop steht der Rückweg im Inhalt) */
  onBack?: (() => void) | null;
  /** Name des Pfeils zurück */
  backLabel?: string;
  actions?: ReactNode;
  closeLabel: string;
  /** Nur am Telefon unter dem Inhalt: die Quellenzeile, die das Blatt sonst verdeckt */
  footer?: ReactNode;
  children?: ReactNode;
  cardRef?: Ref<HTMLElement> | undefined;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const escape = useRef(onEscape);
  escape.current = onEscape;
  const [drag, setDrag] = useState(0);
  const touch = useRef<number | null>(null);
  const keyboard = useKeyboardInset();

  // Fokus auf die Überschrift, beim Schließen zurück zum Auslöser
  useEffect(() => {
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    heading.current?.focus({ preventScroll: true });
    return () => {
      if (trigger?.isConnected === true && (document.activeElement === document.body || document.activeElement === null)) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        escape.current();
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);

  return (
    <section
      ref={cardRef}
      aria-label={label}
      data-card=""
      data-block=""
      style={{ ...(drag > 0 ? { transform: `translateY(${drag}px)` } : {}), ...(keyboard > 0 ? { bottom: keyboard } : {}) }}
      className={`sheet z-20 overflow-y-auto overscroll-contain bg-panel text-panel-ink group-data-[pure=true]:hidden max-sm:absolute max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[45svh] max-sm:rounded-t-[18px] max-sm:px-4 max-sm:pb-[calc(12px+env(safe-area-inset-bottom))] max-sm:pt-2 ${tall ? 'sm:max-h-[calc(100svh-300px-var(--band-space,0px))]' : 'sm:max-h-[calc(100svh-140px-var(--band-space,0px))]'} sm:rounded-[14px] sm:px-4 sm:pb-4 sm:pt-3`}
      onTouchStart={(event) => {
        touch.current = event.currentTarget.scrollTop <= 0 ? (event.touches[0]?.clientY ?? null) : null;
      }}
      onTouchMove={(event) => {
        const start = touch.current;
        const y = event.touches[0]?.clientY;
        if (start !== null && y !== undefined) {
          setDrag(Math.max(0, y - start));
        }
      }}
      onTouchEnd={() => {
        touch.current = null;
        if (drag > 70) {
          onClose();
        }
        setDrag(0);
      }}
    >
      <div aria-hidden="true" className="mx-auto mb-1.5 h-1 w-10 rounded-sm bg-panel-line sm:hidden" />
      {/* Knöpfe ragen oben und unten über die Zeile der Überschrift hinaus (44 px Tippfläche), damit die Höhe darunter
          die ganze Breite hat: „Mein Haus · etwa 5,7 m hoch (geschätzt)“ bleibt so einzeilig */}
      <div className="flex items-center gap-0.5 sm:gap-1">
        {onBack === null ? null : (
          <button type="button" aria-label={backLabel} className={`${ICON} -my-2.5 -ml-3 text-lime sm:hidden`} onClick={onBack}>
            <BackIcon />
          </button>
        )}
        <h2 ref={heading} tabIndex={-1} className="min-w-0 flex-1 font-display text-lg font-semibold leading-[1.3] outline-none sm:text-[19px]">
          {title}
        </h2>
        <div className="-my-2.5 flex items-center gap-0.5 sm:gap-1">
          {actions}
          <button type="button" aria-label={closeLabel} className={`${ICON} -mr-2.5`} onClick={onClose}>
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      </div>
      {subtitle === null ? null : <p className={`mt-px text-sm text-panel-soft sm:mt-0.5 sm:text-[15px] ${onBack === null ? '' : 'max-sm:pl-8'}`}>{subtitle}</p>}
      {children}
      {/* Links im Fließtext unterstrichen, nicht nur farbig (axe: link-in-text-block) */}
      {footer === null ? null : <div className="pt-3.5 text-center text-xs text-panel-soft sm:hidden [&_a]:underline">{footer}</div>}
    </section>
  );
}

/**
 * Höhe der Bildschirmtastatur am Telefon (visualViewport): Das Blatt rückt darüber, damit das aktive Feld bei
 * „Anderer Weg“ sichtbar bleibt. 0 ohne Tastatur und am Desktop.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (viewport === null || viewport === undefined) {
      return undefined;
    }
    const update = () => setInset(window.innerWidth < 640 ? Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)) : 0);
    viewport.addEventListener('resize', update);
    return () => viewport.removeEventListener('resize', update);
  }, []);
  return inset;
}
