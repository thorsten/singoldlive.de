import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveResponse, WarningsBlock } from '../api/types';
import { fixture, fixtureClock, FIXTURE_NOW, mockApi } from '../test/api';
import { frostItem, severeItem, staleBlock, warningItem, warningsBlock } from '../test/warnings';
import { HomePage } from './HomePage';
import KioskPage from './KioskPage';

/**
 * /api/live aus den Fixtures mit einem selbst gebauten Block „warnings“ (src/test/warnings.ts) statt des echten ohne
 * Warnung; undefined: ohne den Block, wie eine Antwort aus einem alten Cache
 */
function liveWith(warnings: WarningsBlock | undefined, changes: Partial<LiveResponse> = {}): LiveResponse {
  const { warnings: _real, ...live } = fixture<LiveResponse>('/api/live');
  return { ...live, ...(warnings === undefined ? {} : { warnings }), ...changes };
}

async function home(warnings: WarningsBlock | undefined) {
  mockApi({ '/api/live': liveWith(warnings) });
  const view = render(<HomePage />);
  await screen.findByRole('region', { name: 'Amtliche Wetterwarnungen' });
  return view;
}

const band = () => screen.queryByRole('button', { name: /^Amtliche Wetterwarnung ansehen/ });

describe('weather warnings on the start page', () => {
  beforeEach(() => {
    fixtureClock();
  });

  it('shows nothing new without a warning, and says so in the sky view with the time of the fetch', async () => {
    await home(warningsBlock());

    expect(band()).not.toBeInTheDocument();
    expect(screen.queryByTestId('warnmeldung')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Himmel zeigen' }));
    expect(screen.getByTestId('warnzeile')).toHaveTextContent('Keine amtliche Wetterwarnung für Schwabmünchen. Stand 18:15 Uhr.');
    expect(within(screen.getByTestId('warnzeile')).queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Amtliche Wetterwarnungen' })).toHaveTextContent('Keine amtliche Wetterwarnung für Schwabmünchen. Stand 18:15 Uhr.');
  });

  it.each([
    ['the source is stale', staleBlock()],
    ['the block is missing', undefined],
    ['the block was never fetched', warningsBlock([], { updatedAt: null, stale: true, state: 'unknown', text: 'Wetterwarnungen gerade nicht abrufbar.' })],
    // Whatever the text of a stale block says: the page does not repeat it
    ['a stale block still carries the old sentence', warningsBlock([], { stale: true })],
  ])('never says "keine Warnung" when %s', async (_case, block) => {
    await home(block);

    await userEvent.click(screen.getByRole('button', { name: 'Himmel zeigen' }));
    const line = screen.getByTestId('warnzeile');
    expect(line).toHaveTextContent('Wetterwarnungen gerade nicht abrufbar.');
    expect(within(line).getByRole('link', { name: 'Warnungen beim DWD' })).toHaveAttribute('href', 'https://www.dwd.de/warnungen');
    expect(screen.getByRole('region', { name: 'Amtliche Wetterwarnungen' })).toHaveTextContent('Wetterwarnungen gerade nicht abrufbar.');
    // Nowhere on the page, visible or for screen readers
    expect(document.body.textContent).not.toMatch(/keine (amtliche )?(wetter)?warnung/i);
    expect(band()).not.toBeInTheDocument();
  });

  it('never says "keine Warnung" on an old answer either', async () => {
    mockApi({ '/api/live': liveWith(warningsBlock(), { generatedAt: '2026-12-22T17:00:00+01:00' }) });
    render(<HomePage />);

    expect(await screen.findByRole('heading', { level: 1, name: /^Keine neuen Daten/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Himmel zeigen' }));
    expect(screen.getByTestId('warnzeile')).toHaveTextContent('Wetterwarnungen gerade nicht abrufbar.');
    expect(document.body.textContent).not.toMatch(/keine (amtliche )?(wetter)?warnung/i);
  });

  it('shows one warning as a band with level as word and sign, and opens the card', async () => {
    await home(warningsBlock([warningItem()]));

    const button = band();
    expect(button).toBeInTheDocument();
    expect(button).toHaveTextContent('Amtliche WARNUNG vor WINDBÖEN');
    expect(button).toHaveTextContent('Stufe 1 von 4 · bis Mittwoch 04:00 Uhr');
    // Der Name ist der sichtbare Text, davor steht, was der Tipp tut (axe: label-content-name-mismatch)
    expect(button).toHaveAccessibleName(/^Amtliche Wetterwarnung ansehen:\s*Amtliche WARNUNG vor WINDBÖEN\s*Stufe 1 von 4 · bis Mittwoch 04:00 Uhr$/);
    expect(button).not.toHaveAttribute('aria-label');
    expect(button).toHaveAttribute('data-block', 'warning');
    expect(button).toHaveAttribute('data-level', '1');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    // The sign carries the level as a digit, not only as a colour
    expect(button?.querySelector('svg text')).toHaveTextContent('1');
    // Low level: hidden in "Nur Stadt", announced politely
    expect(button).toHaveClass('group-data-[pure=true]:hidden');
    expect(screen.getByRole('status')).toHaveTextContent('Amtliche WARNUNG vor WINDBÖEN');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await userEvent.click(button as HTMLElement);
    const card = screen.getByRole('region', { name: 'Amtliche Wetterwarnung' });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(within(card).getByRole('heading', { level: 2, name: 'Amtliche WARNUNG vor WINDBÖEN' })).toHaveFocus();
    expect(card).toHaveTextContent('Stufe 1 von 4');
    expect(card).toHaveTextContent('Gültig von Dienstag, 22.12.2026, 18:00 Uhr bis Mittwoch, 23.12.2026, 04:00 Uhr.');
    expect(within(card).getByTestId('warntext')).toHaveTextContent('Es treten Windböen mit Geschwindigkeiten um 55 km/h (15 m/s, 30 kn, Bft 7) aus westlicher Richtung auf.');
    expect(card).toHaveTextContent('Herausgeber: DWD / Nationales Warnzentrum Offenbach');
    expect(card).toHaveTextContent('Stand 18:15 Uhr. Wetterwarnungen: Deutscher Wetterdienst, CC BY 4.0.');
    expect(within(card).getByRole('link', { name: 'Alle Warnungen beim DWD' })).toHaveAttribute('href', 'https://www.wettergefahren.de');
    expect(card).toHaveTextContent('SingoldLive ist kein Warndienst und meldet sich nicht von selbst. Für Warnungen aufs Telefon: Warn-App NINA oder WarnWetter. Im Notfall 112.');
    expect(card.querySelectorAll('img')).toHaveLength(0);

    // Escape closes, the focus returns to the band; a second click closes too
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Amtliche Wetterwarnung' })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('region', { name: 'Amtliche Wetterwarnung' })).toBeInTheDocument();
    await userEvent.click(button as HTMLElement);
    expect(screen.queryByRole('region', { name: 'Amtliche Wetterwarnung' })).not.toBeInTheDocument();
  });

  it('puts the highest level into the band, counts the others and lists all in the card', async () => {
    await home(warningsBlock([severeItem(), warningItem(), frostItem()]));

    const button = band() as HTMLElement;
    expect(button).toHaveTextContent('Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN');
    expect(button).toHaveTextContent('Stufe 3 von 4 · bis Mittwoch 04:00 Uhr · und 2 weitere');
    expect(button.querySelector('svg text')).toHaveTextContent('3');
    // High level: stays in "Nur Stadt" and is an alert
    expect(button).not.toHaveClass('group-data-[pure=true]:hidden');
    expect(screen.getByRole('alert')).toHaveTextContent('Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN und 2 weitere');

    await userEvent.click(button);
    const card = screen.getByRole('region', { name: 'Amtliche Wetterwarnung' });
    expect(within(card).getByRole('heading', { level: 2, name: '3 amtliche Wetterwarnungen' })).toBeInTheDocument();
    expect(within(card).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      'Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN',
      'Amtliche WARNUNG vor WINDBÖEN',
      'Amtliche WARNUNG vor FROST',
    ]);
    // Line breaks of the texts stay
    const [text] = within(card).getAllByTestId('warntext');
    expect(text?.textContent).toBe('Es treten orkanartige Böen mit Geschwindigkeiten bis 110 km/h auf.\n\nIn Schauernähe sind Orkanböen möglich.');
    expect(text).toHaveClass('whitespace-pre-line');
    expect(within(card).getByTestId('warnhinweis').textContent).toContain('werden.\nSchließen Sie alle Fenster und Türen!');

    // The text version carries every warning in full
    const textVersion = screen.getByRole('region', { name: 'Amtliche Wetterwarnungen' });
    expect(textVersion).toHaveTextContent('3 amtliche Wetterwarnungen für Schwabmünchen. Stand 18:15 Uhr.');
    expect(within(textVersion).getAllByRole('heading', { level: 3 })).toHaveLength(3);
    expect(textVersion).toHaveTextContent('In Schauernähe sind Orkanböen möglich.');
  });

  it('says from when for a warning that begins later', async () => {
    await home(warningsBlock([warningItem({ upcoming: true, start: '2026-12-22T23:00:00+00:00', period: 'ab 00:00 Uhr' })]));

    expect(band()).toHaveTextContent('Stufe 1 von 4 · ab 00:00 Uhr');
  });

  it('drops a warning that has run out although the answer still lists it', async () => {
    await home(warningsBlock([severeItem({ expires: '2026-12-22T17:16:00+00:00' })]));

    expect(band()).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/keine (amtliche )?(wetter)?warnung/i);
  });

  it('keeps a warning of an old fetch that still holds and says that the state is old', async () => {
    await home(staleBlock([severeItem()]));

    expect(band()).toHaveTextContent('Stufe 3 von 4 · bis Mittwoch 04:00 Uhr · Gerade nicht abrufbar, letzter Stand 18:15 Uhr.');
    await userEvent.click(band() as HTMLElement);
    expect(screen.getByRole('region', { name: 'Amtliche Wetterwarnung' })).toHaveTextContent('Gerade nicht abrufbar, letzter Stand 18:15 Uhr. Wetterwarnungen: Deutscher Wetterdienst, CC BY 4.0.');
    expect(screen.getByRole('region', { name: 'Amtliche Wetterwarnungen' })).toHaveTextContent('Wetterwarnungen gerade nicht abrufbar. Gerade nicht abrufbar, letzter Stand 18:15 Uhr.');
  });

  it('puts texts with markup into the page as text, never as HTML', async () => {
    const description = 'Böen <script>window.hacked = 1</script> & "Sturm" <img src=x onerror="window.hacked = 2">\n  zweite Zeile > 100 km/h';
    const { container } = await home(
      warningsBlock([
        warningItem({
          headline: 'Amtliche WARNUNG vor <b>WINDBÖEN</b>',
          description,
          instruction: '</script><script>window.hacked = 3</script><a href="javascript:alert(4)">x</a>',
          sender: '<i>DWD</i>',
        }),
      ]),
    );
    await userEvent.click(band() as HTMLElement);
    const card = screen.getByRole('region', { name: 'Amtliche Wetterwarnung' });

    // Exactly the characters of the source, special characters and leading blanks included
    expect(within(card).getByTestId('warntext').textContent).toBe(description);
    expect(within(card).getByTestId('warnhinweis').textContent).toBe('</script><script>window.hacked = 3</script><a href="javascript:alert(4)">x</a>');
    expect(within(card).getByRole('heading', { level: 2 }).textContent).toBe('Amtliche WARNUNG vor <b>WINDBÖEN</b>');
    expect(card).toHaveTextContent('Herausgeber: <i>DWD</i>');
    // No element came out of them: not in the card, the band, the announcement or the text version
    expect(container.querySelectorAll('script, img[src="x"], img[onerror], b, i')).toHaveLength(0);
    expect(container.querySelectorAll('a[href^="javascript"]')).toHaveLength(0);
    expect(container.innerHTML).toContain('&lt;script&gt;window.hacked = 1&lt;/script&gt;');
    expect((window as unknown as { hacked?: number }).hacked).toBeUndefined();
    expect(band()?.textContent).toContain('Amtliche WARNUNG vor <b>WINDBÖEN</b>');
  });

  it('announces a warning when it appears, not with every answer', async () => {
    const first = liveWith(warningsBlock([severeItem(), warningItem()]));
    // The next answers: a new time of the fetch and a new sentence, the same warnings
    const next = (minute: number) => liveWith(warningsBlock([severeItem(), warningItem()], { updatedAt: `2026-12-22T17:${minute}:00+00:00`, text: `2 amtliche Wetterwarnungen für Schwabmünchen. Stand 18:${minute} Uhr.` }), {
      generatedAt: `2026-12-22T17:${minute}:30+00:00`,
    });
    const answers = [first, next(18), next(23)];
    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const path = String(input);
        if (path !== '/api/live') {
          return Promise.resolve(new Response('{"events":[]}', { status: 200 }));
        }
        const body = answers[Math.min(calls, answers.length - 1)];
        calls += 1;
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
      }),
    );
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'], now: FIXTURE_NOW, shouldAdvanceTime: true });
    render(<HomePage />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN und 1 weitere');

    const changes: MutationRecord[] = [];
    const observer = new MutationObserver((records) => changes.push(...records));
    observer.observe(alert, { childList: true, characterData: true, subtree: true, attributes: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    await waitFor(() => expect(calls).toBeGreaterThanOrEqual(3));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Amtliche Wetterwarnungen' })).toHaveTextContent('Stand 18:23 Uhr.'));
    observer.disconnect();

    // The same element with the same text: nothing for a screen reader to read again
    expect(screen.getByRole('alert')).toBe(alert);
    expect(changes).toEqual([]);
  });

  it('opens the card from the sky view', async () => {
    await home(warningsBlock([warningItem(), frostItem()]));

    await userEvent.click(screen.getByRole('button', { name: 'Himmel zeigen' }));
    expect(screen.getByTestId('warnzeile')).toHaveTextContent('2 amtliche Wetterwarnungen für Schwabmünchen. Stand 18:15 Uhr.');
    await userEvent.click(screen.getByRole('button', { name: 'Warnungen ansehen' }));
    expect(screen.getByRole('region', { name: 'Amtliche Wetterwarnung' })).toBeInTheDocument();
  });
});

describe('weather warnings in the kiosk', () => {
  beforeEach(() => {
    fixtureClock();
  });

  it('shows the band without anything to operate', async () => {
    mockApi({ '/api/live': liveWith(warningsBlock([severeItem(), warningItem()])) });
    const { container } = render(<KioskPage />);

    const shown = await screen.findByTestId('warnband');
    expect(shown).toHaveTextContent('Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN');
    expect(shown).toHaveTextContent('Stufe 3 von 4 · bis Mittwoch 04:00 Uhr · und 1 weitere');
    expect(shown.querySelector('svg text')).toHaveTextContent('3');
    expect(screen.getByRole('alert')).toHaveTextContent('Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN und 1 weitere');
    expect(container.querySelectorAll('a, button, input, select, textarea, [tabindex]')).toHaveLength(0);
  });

  it('shows no band without a warning or without knowing', async () => {
    mockApi({ '/api/live': liveWith(staleBlock()) });
    render(<KioskPage />);

    await screen.findByRole('heading', { level: 1, name: /^Der nächste Zug nach Kempten kommt in neun Minuten\./ });
    expect(screen.queryByTestId('warnband')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/keine (amtliche )?(wetter)?warnung/i);
  });
});

/**
 * Das Band steht zweimal: im ersten HTML des Servers (templates/_live_hero.html.twig) und in React. Verglichen wird
 * der Aufbau: Elemente und Klassen. Text und Twig-Ausdrücke bleiben außen vor.
 */
describe('band in the first HTML', () => {
  beforeEach(() => {
    fixtureClock();
  });

  function shape(element: Element, out: string[] = []): string[] {
    out.push(`${element.tagName.toLowerCase()} ${(element.getAttribute('class') ?? '').trim().replace(/\s+/g, ' ')}`);
    for (const child of Array.from(element.children)) {
      shape(child, out);
    }
    return out;
  }

  it('is built in Twig like in React', async () => {
    const twig = readFileSync(join(__dirname, '..', '..', '..', 'templates', '_live_hero.html.twig'), 'utf8').replace(/\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}/g, '');
    const server = new DOMParser().parseFromString(twig, 'text/html');
    // Without the Twig expressions the band of the server is the prominent one: the class for "Nur Stadt" is an expression
    await home(warningsBlock([severeItem()]));

    const serverBand = server.querySelector('button[data-block="warning"]');
    expect(serverBand).not.toBeNull();
    expect(shape(serverBand as Element)).toEqual(shape(band() as HTMLElement));
    const serverMessage = server.querySelector('[data-testid="warnmeldung"]');
    expect(serverMessage?.className).toBe(screen.getByTestId('warnmeldung').className);
    // Both follow the head and stand in the same column
    expect(serverBand?.parentElement?.className).toBe(band()?.parentElement?.className);
  });
});
