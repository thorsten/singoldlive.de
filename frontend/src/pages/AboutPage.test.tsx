import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageShell } from '../components/layout/PageShell';
import AboutPage from './AboutPage';

/** Sichtbarer Text ohne Umbrüche aus dem Quelltext */
const text = (element: Element | null) => (element?.textContent ?? '').replace(/\s+/g, ' ');

describe('AboutPage', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  /**
   * Jeder Hinweis auf Quelle, Lizenz und „bearbeitet“, der vor dem 26.12.2026 im Menü oder unter „Quellen und Lizenzen“
   * auf /methodik stand (Vergleich Punkt für Punkt in docs/DECISIONS.md), und die Pflichtangaben aus CLAUDE.md.
   */
  it('names every source with its licence, as the menu and /methodik did before', () => {
    render(<AboutPage />);
    const heading = screen.getByRole('heading', { level: 2, name: 'Quellen' });
    expect(heading).toHaveAttribute('id', 'quellen');
    const list = heading.nextElementSibling;
    expect(list?.tagName).toBe('UL');
    const items = [...(list?.querySelectorAll('li') ?? [])].map(text);
    expect(items).toEqual([
      'Züge: Quelle: DB InfraGO AG, OpenBoards, gesammelt von Singoldtakt.',
      'Solarstrom und Anlagen: Marktstammdatenregister, geschätzt von Singoldstrom mit Wetterdaten von Open-Meteo.',
      'Ladesäulen: Ladesäulenregister, Status über Singoldstrom.',
      'Buslinien: Augsburger Verkehrs- und Tarifverbund GmbH (AVV), CC BY 4.0, bearbeitet. Bearbeitet heißt: Linien je Haltestelle zusammengefasst und Abkürzungen in Zielen ausgeschrieben. Lage der Haltestellen: OpenStreetMap.',
      'Wetter: Open-Meteo, CC BY 4.0. Modellwerte für die Stadtmitte, keine Messstation.',
      'Radardaten: Deutscher Wetterdienst, bearbeitet, CC BY 4.0, über Bright Sky. Bearbeitet heißt: auf den Ausschnitt um Schwabmünchen gekürzt und in sieben Stufen eingeteilt.',
      'Wetterwarnungen: Deutscher Wetterdienst, CC BY 4.0. Texte im Wortlaut; wir zeigen nur die Warnungen für Schwabmünchen und sortieren sie nach Stufe.',
      'Karte: © OpenStreetMap-Mitwirkende, Open Database License (ODbL 1.0). Die daraus erzeugten Kartendateien stehen ebenfalls unter der ODbL.',
      'Gebäude, Adressen und Bodenhöhen: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, bearbeitet (das Gelände zwischen den Häusern ist daraus berechnet). Adressen, die nur OpenStreetMap kennt, nennt die Hauskarte mit dieser Quelle.',
      'Bäume: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, bearbeitet. Bearbeitet heißt: Standort und Höhe übernommen, Bäume mitten in einem Gebäude weggelassen, die Krone aus der Höhe geschätzt.',
    ]);
    const links = [...(list?.querySelectorAll('a') ?? [])].map((link) => [link.textContent, link.getAttribute('href')]);
    expect(links).toEqual([
      ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/deed.de'],
      ['Open-Meteo', 'https://open-meteo.com'],
      ['Deutscher Wetterdienst', 'https://www.dwd.de'],
      ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/deed.de'],
      ['Bright Sky', 'https://brightsky.dev'],
      ['Deutscher Wetterdienst', 'https://www.dwd.de/warnungen'],
      ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/deed.de'],
      ['© OpenStreetMap-Mitwirkende', 'https://www.openstreetmap.org/copyright'],
      ['Open Database License (ODbL 1.0)', 'https://opendatacommons.org/licenses/odbl/1-0/'],
      ['www.geodaten.bayern.de', 'https://www.geodaten.bayern.de'],
      ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/deed.de'],
      ['www.geodaten.bayern.de', 'https://www.geodaten.bayern.de'],
      ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/deed.de'],
    ]);
  });

  it('says why the site exists, who runs it and that it is no offer of the railway or the town', () => {
    render(<AboutPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Über das Projekt' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Warum es das gibt',
      'Über mich',
      'Die Geschwister',
      'Quellcode',
      'Quellen',
    ]);
    const article = screen.getByRole('article');
    expect(text(article)).toContain('SingoldLive zeigt Schwabmünchen in 3D, so wie es gerade ist');
    expect(text(article)).toContain('Ich bin Thorsten Rinne, wohne in Schwabmünchen und entwickle beruflich Software.');
    expect(text(article)).toContain('Ein privates Projekt. Kein Angebot der Bahn, der BRB oder der Stadt.');
    const links: [string, string][] = [
      ['Methodik', '/methodik'],
      ['E-Mail', 'mailto:thorsten@singoldlive.de'],
      ['SingoldStrom', 'https://singoldstrom.de'],
      ['SingoldTakt', 'https://singoldtakt.de'],
      ['github.com/thorsten/singoldlive.de', 'https://github.com/thorsten/singoldlive.de'],
    ];
    for (const [name, href] of links) {
      expect(within(article).getByRole('link', { name })).toHaveAttribute('href', href);
    }
  });

  it('shows the portrait round, at 160 px and loaded lazily', () => {
    render(<AboutPage />);
    const image = screen.getByRole('img', { name: 'Thorsten Rinne' });
    expect(image).toHaveAttribute('loading', 'lazy');
    expect(image).toHaveAttribute('width', '160');
    expect(image).toHaveAttribute('height', '160');
    expect(image).toHaveClass('rounded-full');
  });

  it('opens the report form from the text and gives the focus back', async () => {
    render(
      <PageShell>
        <AboutPage />
      </PageShell>,
    );
    const button = within(screen.getByRole('article')).getByRole('button', { name: '„Fehler gefunden?“' });
    await userEvent.click(button);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('open');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Schließen' }));
    expect(button).toHaveFocus();
  });

  it('jumps to the sources when the address names them', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    window.history.replaceState(null, '', '/ueber#quellen');
    render(<AboutPage />);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toBe(screen.getByRole('heading', { name: 'Quellen' }));
  });

  it('stays at the top without a fragment and with an unknown one', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(<AboutPage />).unmount();
    window.history.replaceState(null, '', '/ueber#gibt-es-nicht');
    render(<AboutPage />);
    expect(scroll).not.toHaveBeenCalled();
  });
});
