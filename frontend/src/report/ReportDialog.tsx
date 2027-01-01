import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { loadQuality } from '../engine/quality';
import { loadHome } from '../search/house';
import { captureCity, ImageError, shrinkImage } from './images';
import { ExternalLink } from '../components/ExternalLink';
import {
  chosenHouse,
  contextRows,
  emailError,
  formEntries,
  mailtoHref,
  MESSAGE_MAX,
  messageError,
  MIN_SECONDS,
  readAnswer,
  readView,
  REPORT_EVENT,
  type Environment,
  type ReportOrigin,
} from './report';

const FIELD = 'w-full rounded-xl border border-panel-line bg-panel-field px-3.5 text-panel-ink placeholder:text-panel-soft aria-[invalid=true]:border-problem';
const LINK = 'text-lime underline underline-offset-2';
const PRIMARY = 'inline-flex min-h-11 items-center justify-center rounded-full bg-lime px-5 font-bold text-panel disabled:opacity-60';
const SECONDARY = 'inline-flex min-h-11 items-center justify-center rounded-full border border-panel-line px-5 font-bold text-panel-ink';

type Status = { kind: 'editing' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'failed'; message: string } | { kind: 'offline' };

interface Meta {
  available: boolean | null;
  token: string | null;
  build: string | null;
  /** Zeitpunkt, zu dem der Stempel kam: Der Server will mindestens drei Sekunden bis zum Senden */
  at: number;
}

const NO_META: Meta = { available: null, token: null, build: null, at: 0 };

async function fetchMeta(): Promise<Meta> {
  try {
    const response = await fetch('/api/meta', { headers: { Accept: 'application/json' }, cache: 'no-store' });
    const data = (await response.json()) as { build?: unknown; report?: { available?: unknown; token?: unknown } };
    return {
      available: data.report?.available === true,
      token: typeof data.report?.token === 'string' ? data.report.token : null,
      build: typeof data.build === 'string' ? data.build : null,
      at: Date.now(),
    };
  } catch {
    return { ...NO_META, at: Date.now() };
  }
}

function environment(build: string | null): Environment {
  const canvas = document.querySelector('canvas[data-target]');
  const level = canvas instanceof HTMLElement ? canvas.dataset['quality'] : undefined;
  return {
    build,
    view: readView(),
    screen: { width: window.innerWidth, height: window.innerHeight, ratio: window.devicePixelRatio || 1 },
    browser: navigator.userAgent,
    quality: level === undefined ? null : { level, fixed: loadQuality() !== 'auto' },
    now: new Date(),
  };
}

/** Vorschau eines Bilds als Objekt-URL, freigegeben, sobald das Bild wechselt */
function usePreview(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (blob === null || typeof URL.createObjectURL !== 'function') {
      setUrl(null);
      return undefined;
    }
    let created: string;
    try {
      created = URL.createObjectURL(blob);
    } catch {
      setUrl(null);
      return undefined;
    }
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [blob]);
  return url;
}

function Switch({ checked, onChange, children, hint = null }: { checked: boolean; onChange: (value: boolean) => void; children: ReactNode; hint?: ReactNode }) {
  const hintId = useId();
  return (
    <div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          aria-describedby={hint === null ? undefined : hintId}
          onChange={(event) => onChange(event.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="relative h-6 w-10 shrink-0 rounded-full border border-panel-line bg-panel-field transition-colors peer-checked:border-lime peer-checked:bg-lime peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-link after:absolute after:left-0.5 after:top-0.5 after:size-[18px] after:rounded-full after:bg-panel-ink after:transition-transform peer-checked:after:translate-x-4 peer-checked:after:bg-panel"
        />
        <span className="font-bold">{children}</span>
      </label>
      {hint === null ? null : (
        <p id={hintId} className="-mt-1 pl-[52px] text-sm text-panel-soft">
          {hint}
        </p>
      )}
    </div>
  );
}

/**
 * „Fehler gefunden?“: natives <dialog>, am Telefon bildschirmfüllend, einmal je Seite (PageShell). Öffnet sich über
 * openReport() aus dem Menü und aus den Karten von Haus, Ort und Haltestelle. Ohne eingerichteten Versand (/api/meta)
 * bleibt nur „E-Mail schreiben“. Auf dem Server wird nichts gespeichert (docs/DECISIONS.md, Fehler melden).
 */
export function ReportDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const ids = { message: useId(), name: useId(), email: useId(), image: useId(), count: useId() };
  const [origin, setOrigin] = useState<ReportOrigin>({});
  const [meta, setMeta] = useState<Meta>(NO_META);
  const [env, setEnv] = useState<Environment | null>(null);
  const [message, setMessage] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [trap, setTrap] = useState('');
  const [cityImage, setCityImage] = useState<Blob | null>(null);
  const [useCity, setUseCity] = useState(true);
  const [ownImage, setOwnImage] = useState<Blob | null>(null);
  const [ownImageName, setOwnImageName] = useState('');
  const [sendContext, setSendContext] = useState(true);
  const [address, setAddress] = useState<string | null>(null);
  const [houseKnown, setHouseKnown] = useState(false);
  const [sendAddress, setSendAddress] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<Status>({ kind: 'editing' });
  const trigger = useRef<HTMLElement | null>(null);
  const cityPreview = usePreview(cityImage);
  const ownPreview = usePreview(ownImage);

  const open = useCallback((next: ReportOrigin) => {
    trigger.current = next.returnFocus ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const house = chosenHouse();
    const home = loadHome();
    const known = house !== null || home !== null;
    setOrigin(next);
    setMessage('');
    setName('');
    setEmail('');
    setTrap('');
    setOwnImage(null);
    setOwnImageName('');
    setCityImage(null);
    // Mit gewähltem oder gemerktem Haus ist das Bild nicht vorausgewählt: „Mein Haus“ soll nicht unbemerkt mitgehen
    setUseCity(!known);
    setSendContext(true);
    setHouseKnown(known);
    setAddress(house?.address ?? (home === null ? null : `${home.street} ${home.number}`));
    setSendAddress(false);
    setErrors({});
    setStatus({ kind: 'editing' });
    setMeta(NO_META);
    setEnv(environment(null));
    const element = dialog.current;
    if (element !== null && !element.open) {
      if (typeof element.showModal === 'function') {
        element.showModal();
      } else {
        element.setAttribute('open', '');
      }
    }
    textarea.current?.focus();
    // Gleich nach dem Öffnen: Das Bild zeigt die Stadt, wie sie war, als jemand den Fehler sah
    void captureCity().then(setCityImage);
    void fetchMeta().then((loaded) => {
      setMeta(loaded);
      setEnv(environment(loaded.build));
    });
  }, []);

  useEffect(() => {
    const listener = (event: Event) => open((event as CustomEvent<ReportOrigin | null>).detail ?? {});
    window.addEventListener(REPORT_EVENT, listener);
    return () => window.removeEventListener(REPORT_EVENT, listener);
  }, [open]);

  const started = message.trim() !== '' && status.kind !== 'sent';

  const close = useCallback(() => {
    dialog.current?.close();
    dialog.current?.removeAttribute('open');
    // Zurück zum Auslöser: Menüpunkt (dann der Knopf des Menüs) oder „Stimmt etwas nicht?“ in der Karte
    const back = trigger.current;
    if (back?.isConnected === true) {
      back.focus({ preventScroll: true });
    }
  }, []);
  const ask = useCallback(() => {
    if (!started || window.confirm('Die begonnene Meldung verwerfen?')) {
      close();
    }
  }, [started, close]);

  const exactView = sendAddress && address !== null;
  const rows = useMemo(() => (env === null ? [] : contextRows(env, exactView)), [env, exactView]);
  const context = sendContext ? rows : [];
  const image = ownImage ?? (useCity ? cityImage : null);
  const sentAddress = sendAddress ? address : null;
  const mailto = mailtoHref({ message, about: origin.about ?? '', address: sentAddress, context });
  const available = meta.available !== false;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    const messageProblem = messageError(message);
    const emailProblem = emailError(email);
    if (messageProblem !== null) {
      found['message'] = messageProblem;
    }
    if (emailProblem !== null) {
      found['email'] = emailProblem;
    }
    setErrors(found);
    if (Object.keys(found).length > 0) {
      document.getElementById(found['message'] === undefined ? ids.email : ids.message)?.focus();
      return;
    }
    // Ohne Netz gar nicht erst senden: Der Text bleibt stehen
    if (!navigator.onLine) {
      setStatus({ kind: 'offline' });
      return;
    }
    setStatus({ kind: 'sending' });
    let current = meta;
    if (current.token === null) {
      current = await fetchMeta();
      setMeta(current);
    }
    const wait = MIN_SECONDS * 1000 + 200 - (Date.now() - current.at);
    if (wait > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, wait));
    }
    const body = new FormData();
    for (const [key, value] of formEntries({ message, name, email, about: origin.about ?? '', address: sentAddress, context, token: current.token ?? '', trap })) {
      body.append(key, value);
    }
    if (image !== null) {
      body.append('image', image, 'bild.jpg');
    }
    try {
      const response = await fetch('/api/report', { method: 'POST', body, cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'application/json' } });
      const answer = readAnswer(response.status, await response.json().catch(() => null));
      if (answer.kind === 'sent') {
        setStatus({ kind: 'sent' });
      } else if (answer.kind === 'invalid') {
        setErrors(answer.errors);
        setStatus({ kind: 'editing' });
      } else {
        if (answer.token !== null) {
          setMeta({ ...current, token: answer.token, at: Date.now() });
        }
        setStatus({ kind: 'failed', message: answer.message });
      }
    } catch {
      setStatus({ kind: 'failed', message: navigator.onLine ? 'Die Meldung ließ sich gerade nicht verschicken.' : 'Kein Netz: Die Meldung wurde nicht gesendet.' });
    }
  };

  const chooseImage = async (file: File | undefined) => {
    setErrors(({ image: _image, ...rest }) => rest);
    if (file === undefined) {
      return;
    }
    try {
      setOwnImage(await shrinkImage(file));
      setOwnImageName(file.name);
    } catch (error) {
      setOwnImage(null);
      setErrors((previous) => ({ ...previous, image: error instanceof ImageError ? error.message : 'Dieses Bild kann der Browser nicht lesen.' }));
    }
  };

  const fieldError = (key: string, id: string) =>
    errors[key] === undefined ? null : (
      <p id={`${id}-error`} className="mt-1 text-sm font-bold text-[#ff8a80]">
        {errors[key]}
      </p>
    );
  const described = (key: string, id: string, extra?: string) => [errors[key] === undefined ? null : `${id}-error`, extra ?? null].filter((part) => part !== null).join(' ') || undefined;

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      data-report=""
      className="m-auto overflow-hidden bg-panel p-0 text-panel-ink backdrop:bg-black/60 max-sm:h-[100dvh] max-sm:max-h-none max-sm:w-full max-sm:max-w-none sm:max-h-[calc(100dvh-2rem)] sm:w-[min(36rem,calc(100vw-2rem))] sm:rounded-[18px] [&:not([open])]:hidden"
      onCancel={(event) => {
        // Escape: bei begonnenem Text nachfragen
        event.preventDefault();
        ask();
      }}
      onKeyDown={(event) => {
        // Die Karte darunter schließt sonst mit (StageCard hört am document)
        if (event.key === 'Escape') {
          event.stopPropagation();
        }
      }}
    >
      <div className="flex h-full max-h-[inherit] flex-col max-sm:pb-[env(safe-area-inset-bottom)] max-sm:pt-[env(safe-area-inset-top)]">
        <div className="flex items-center gap-2 border-b border-panel-line px-4 py-2 sm:px-5">
          <h2 id={titleId} className="flex-1 font-display text-xl font-semibold">
            Fehler gefunden?
          </h2>
          <button type="button" aria-label="Schließen" className="-mr-2 grid size-11 place-items-center rounded-full hover:bg-panel-raise" onClick={ask}>
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        {status.kind === 'sent' ? (
          <div className="flex flex-1 flex-col items-start gap-4 px-4 py-6 sm:px-5" role="status">
            <p className="text-lg font-bold">Danke, ist angekommen.</p>
            <button type="button" className={PRIMARY} onClick={close}>
              Schließen
            </button>
          </div>
        ) : (
          <form noValidate className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void submit(event)}>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
              {origin.about === undefined ? null : <p className="text-sm text-panel-soft">Betrifft: {origin.about}</p>}
              {origin.osm === undefined ? null : (
                <p className="text-sm">
                  Öffnungszeiten oder Name falsch? Das wird in OpenStreetMap für alle richtig:{' '}
                  <ExternalLink className={LINK} href={origin.osm}>
                    In OpenStreetMap melden
                  </ExternalLink>
                </p>
              )}
              <div>
                <label htmlFor={ids.message} className="block font-bold">
                  Was stimmt nicht? <span className="font-normal text-panel-soft">(Pflicht)</span>
                </label>
                <textarea
                  ref={textarea}
                  id={ids.message}
                  required
                  rows={5}
                  maxLength={MESSAGE_MAX}
                  value={message}
                  aria-invalid={errors['message'] !== undefined}
                  aria-describedby={described('message', ids.message, ids.count)}
                  onChange={(event) => setMessage(event.target.value)}
                  className={`${FIELD} mt-1 min-h-28 py-2.5`}
                />
                <p id={ids.count} className="mt-0.5 text-right text-xs text-panel-soft">
                  {[...message].length} von 2 000 Zeichen, mindestens 10
                </p>
                {fieldError('message', ids.message)}
              </div>

              {available ? (
                <>
                  {cityImage === null || ownImage !== null ? null : (
                    <div>
                      <Switch checked={useCity} onChange={setUseCity} hint="Schilder und Karten sind darauf nicht zu sehen.">
                        Bild der Stadt mitschicken
                      </Switch>
                      {useCity && cityPreview !== null ? <img src={cityPreview} alt="Vorschau: Bild der Stadt, wie es mitgeht" className="mt-1 max-h-40 rounded-lg border border-panel-line" /> : null}
                    </div>
                  )}
                  <div>
                    <label htmlFor={ids.image} className="block font-bold">
                      {cityImage === null ? 'Eigenes Bild mitschicken' : 'Eigenes Bild stattdessen'} <span className="font-normal text-panel-soft">(JPEG, PNG oder WebP, freiwillig)</span>
                    </label>
                    <input
                      id={ids.image}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      aria-invalid={errors['image'] !== undefined}
                      aria-describedby={described('image', ids.image)}
                      onChange={(event) => void chooseImage(event.target.files?.[0])}
                      className="mt-1 block w-full text-sm file:mr-3 file:min-h-11 file:rounded-full file:border file:border-panel-line file:bg-panel-raise file:px-4 file:font-bold file:text-panel-ink"
                    />
                    {fieldError('image', ids.image)}
                    {ownImage === null ? null : (
                      <div className="mt-2 flex items-start gap-3">
                        {ownPreview === null ? null : <img src={ownPreview} alt={`Vorschau: ${ownImageName}`} className="max-h-28 rounded-lg border border-panel-line" />}
                        <button
                          type="button"
                          className={`${LINK} min-h-11 text-sm font-bold`}
                          onClick={() => {
                            setOwnImage(null);
                            setOwnImageName('');
                            const input = document.getElementById(ids.image);
                            if (input instanceof HTMLInputElement) {
                              input.value = '';
                            }
                          }}
                        >
                          Eigenes Bild entfernen
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor={ids.name} className="block font-bold">
                        Name <span className="font-normal text-panel-soft">(freiwillig)</span>
                      </label>
                      <input id={ids.name} type="text" autoComplete="name" maxLength={100} value={name} onChange={(event) => setName(event.target.value)} className={`${FIELD} mt-1 h-11`} aria-describedby={`${ids.name}-hint`} />
                    </div>
                    <div>
                      <label htmlFor={ids.email} className="block font-bold">
                        E-Mail <span className="font-normal text-panel-soft">(freiwillig)</span>
                      </label>
                      <input
                        id={ids.email}
                        type="email"
                        autoComplete="email"
                        inputMode="email"
                        maxLength={254}
                        value={email}
                        aria-invalid={errors['email'] !== undefined}
                        aria-describedby={described('email', ids.email, `${ids.name}-hint`)}
                        onChange={(event) => setEmail(event.target.value)}
                        className={`${FIELD} mt-1 h-11`}
                      />
                      {fieldError('email', ids.email)}
                    </div>
                    <p id={`${ids.name}-hint`} className="-mt-2 text-sm text-panel-soft sm:col-span-2">
                      Nur für Rückfragen.
                    </p>
                  </div>
                  {fieldError('name', ids.name)}
                </>
              ) : (
                <p className="rounded-xl bg-panel-raise px-3.5 py-2.5 text-sm">
                  Der Versand über die Seite ist gerade nicht eingerichtet. „E-Mail schreiben“ öffnet Ihr Mailprogramm mit diesem Text; ein Bild können Sie dort selbst anhängen.
                </p>
              )}

              {houseKnown && address !== null ? (
                <Switch checked={sendAddress} onChange={setSendAddress} hint="Aus: Die Adresse geht nicht mit, der Blickpunkt nur auf 100 m gerundet.">
                  Adresse „{address}“ mitschicken
                </Switch>
              ) : null}

              <details className="rounded-xl border border-panel-line px-3.5 py-1">
                <summary className="flex min-h-11 cursor-pointer items-center font-bold">Das wird mitgeschickt</summary>
                <div className="pb-2 text-sm">
                  <Switch checked={sendContext} onChange={setSendContext}>
                    Diese Angaben mitschicken
                  </Switch>
                  <dl className={`mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 ${sendContext ? '' : 'opacity-50 line-through'}`}>
                    {rows.map((row) => (
                      <div key={row.key} className="contents">
                        <dt className="text-panel-soft">{row.label}</dt>
                        <dd className="min-w-0 break-words">{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-2 text-panel-soft">
                    {sentAddress === null ? 'Keine Adresse.' : `Adresse: ${sentAddress}.`} {image === null ? 'Kein Bild.' : 'Ein Bild als bild.jpg, neu geschrieben ohne Ort und Gerät aus den Metadaten.'}
                    {available ? ' Name und E-Mail nur, wenn eingetragen.' : ''}
                  </p>
                </div>
              </details>

              {/* Falle für einfache Programme: Menschen sehen das Feld nicht und lassen es leer */}
              <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label>
                  Website
                  <input type="text" name="website" tabIndex={-1} autoComplete="off" value={trap} onChange={(event) => setTrap(event.target.value)} />
                </label>
              </div>

              <p className="text-xs text-panel-soft">
                Die Meldung geht als E-Mail an den Betreiber; auf dem Server wird nichts gespeichert.{' '}
                <a className={LINK} href="/datenschutz#fehler-melden">
                  Mehr im Datenschutzhinweis
                </a>
              </p>
            </div>

            <div className="border-t border-panel-line px-4 py-3 sm:px-5" aria-live="polite">
              {status.kind === 'failed' ? <p className="mb-2 text-sm font-bold text-[#ff8a80]">{status.message}</p> : null}
              {status.kind === 'offline' ? <p className="mb-2 text-sm font-bold text-[#ff8a80]">Kein Netz: Die Meldung wurde nicht gesendet. Der Text bleibt hier stehen.</p> : null}
              {/* Wie üblich: Abbrechen links, die Hauptaktion ganz rechts */}
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button type="button" className={SECONDARY} onClick={ask}>
                  Abbrechen
                </button>
                {!available || status.kind === 'failed' || status.kind === 'offline' ? (
                  <a className={available ? SECONDARY : PRIMARY} href={mailto}>
                    E-Mail schreiben
                  </a>
                ) : null}
                {available ? (
                  <button type="submit" className={PRIMARY} disabled={status.kind === 'sending'}>
                    {status.kind === 'sending' ? 'Wird gesendet …' : status.kind === 'failed' || status.kind === 'offline' ? 'Erneut versuchen' : 'Senden'}
                  </button>
                ) : null}
              </div>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
