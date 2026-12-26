import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Menu } from '../components/layout/Menu';
import { saveHome } from '../search/house';
import { CAPTURE_DONE, CAPTURE_REQUEST } from './images';
import { openReport, setChosenHouse } from './report';
import { ReportDialog } from './ReportDialog';

const META = { name: 'SingoldLive', build: 'abc123', report: { available: true, token: '1766656800.sig' } };

interface Sent {
  fields: Record<string, string>;
  image: Blob | null;
}

/** fetch für /api/meta und /api/report; was gesendet wurde, landet in sent */
function mockFetch(report: { status: number; body: unknown } | 'network' = { status: 200, body: { ok: true } }, meta: unknown = META) {
  const sent: Sent[] = [];
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    if (path === '/api/meta') {
      return Promise.resolve(new Response(JSON.stringify(meta), { status: 200 }));
    }
    if (path === '/api/report') {
      const body = init?.body;
      if (body instanceof FormData) {
        const fields: Record<string, string> = {};
        let image: Blob | null = null;
        for (const [key, value] of body.entries()) {
          if (typeof value === 'string') {
            fields[key] = value;
          } else {
            image = value;
          }
        }
        sent.push({ fields, image });
      }
      if (report === 'network') {
        return Promise.reject(new TypeError('Failed to fetch'));
      }
      return Promise.resolve(new Response(JSON.stringify(report.body), { status: report.status }));
    }
    return Promise.resolve(new Response('{}', { status: 404 }));
  });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, sent };
}

/** Canvas der Stadt mit Blickpunkt, das auf die Bitte um ein Bild antwortet (wie engine/webgl/Engine.ts) */
function cityCanvas(target = '1234.4 -567.8') {
  const canvas = document.createElement('canvas');
  Object.assign(canvas.dataset, { target, distance: '612.3', azimuth: '43.6', quality: 'medium' });
  canvas.addEventListener(CAPTURE_REQUEST, () => {
    const picture = document.createElement('canvas');
    picture.toBlob = (callback: BlobCallback) => callback(new Blob(['jpeg'], { type: 'image/jpeg' }));
    canvas.dispatchEvent(new CustomEvent(CAPTURE_DONE, { detail: picture }));
  });
  document.body.append(canvas);
  return canvas;
}

/** Der Stempel aus /api/meta ist älter als drei Sekunden: kein Warten vor dem Senden */
const realNow = Date.now.bind(Date);
function laterThanThreeSeconds(offset = 10_000) {
  vi.spyOn(Date, 'now').mockImplementation(() => realNow() + offset);
}

async function openFromMenu(menu: (panel: HTMLElement) => void = () => undefined) {
  render(
    <>
      <Menu />
      <ReportDialog />
    </>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Menü öffnen' }));
  menu(screen.getByRole('navigation', { name: 'Weitere Seiten' }));
  await userEvent.click(screen.getByRole('button', { name: 'Fehler gefunden?' }));
  const dialog = await screen.findByRole('dialog', { name: 'Fehler gefunden?' });
  // Stempel und Version sind da
  await waitFor(() => expect(within(dialog).getByText('abc123')).toBeInTheDocument());
  return dialog;
}

describe('ReportDialog', () => {
  let canvas: HTMLCanvasElement | null = null;

  beforeEach(() => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    // Vorschau der Bilder: jsdom-Blobs kann Node nicht in Objekt-URLs verwandeln
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:vorschau');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
  });

  afterEach(() => {
    canvas?.remove();
    canvas = null;
    setChosenHouse(null);
  });

  it('opens from the menu after „Status“ with the focus in the text field', async () => {
    mockFetch();
    let items: (string | null)[] = [];
    const dialog = await openFromMenu((panel) => {
      items = within(panel)
        .getAllByRole('listitem')
        .map((item) => item.textContent);
    });
    expect(items).toEqual(['Über das Projekt', 'Methodik', 'Status', 'Fehler gefunden?', 'Quellen', '·Impressum', '·Datenschutz']);
    expect(dialog).toHaveAttribute('open');
    expect(within(dialog).getByRole('textbox', { name: /Was stimmt nicht\?/ })).toHaveFocus();
    expect(within(dialog).getByLabelText(/Name/)).toBeInTheDocument();
    expect(within(dialog).getAllByText('Nur für Rückfragen.')).toHaveLength(1);
    // Ohne 3D kein Bild der Stadt
    expect(within(dialog).queryByRole('switch', { name: /Bild der Stadt/ })).not.toBeInTheDocument();
    expect(within(dialog).getByText('keine 3D-Ansicht')).toBeInTheDocument();
  });

  it('sends a good report with the picture of the city and says thanks', async () => {
    canvas = cityCanvas();
    const { sent } = mockFetch();
    const dialog = await openFromMenu();
    const city = await within(dialog).findByRole('switch', { name: /Bild der Stadt mitschicken/ });
    expect(city).toBeChecked();
    expect(within(dialog).getByText('Schilder und Karten sind darauf nicht zu sehen.')).toBeInTheDocument();
    laterThanThreeSeconds();

    await userEvent.type(within(dialog).getByRole('textbox', { name: /Was stimmt nicht\?/ }), 'Die Brücke fehlt hier.');
    await userEvent.type(within(dialog).getByLabelText(/^E-Mail/), 'erika@example.org');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));

    expect(await within(dialog).findByText('Danke, ist angekommen.')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
    const [report] = sent;
    expect(report?.fields['message']).toBe('Die Brücke fehlt hier.');
    expect(report?.fields['email']).toBe('erika@example.org');
    expect(report?.fields['token']).toBe('1766656800.sig');
    expect(report?.fields['website']).toBe('');
    expect(report?.fields['context_version']).toBe('abc123');
    expect(report?.fields['context_quality']).toBe('mittel (automatisch)');
    expect(report?.image).not.toBeNull();
    expect(report?.image instanceof File ? report.image.name : null).toBe('bild.jpg');
  });

  it('with a remembered house and the defaults, neither address nor exact place go along', async () => {
    // Das Haus liegt genau am Blickpunkt: Die genaue Lage verriete es
    saveHome({ street: 'Musterstraße', number: '1', x: 1234.4, z: -567.8, buildings: [{ set: 'lod2', i: 0, j: 0, index: 7 }], sources: ['lod2'] });
    canvas = cityCanvas('1234.4 -567.8');
    const { sent } = mockFetch();
    const dialog = await openFromMenu();
    const city = await within(dialog).findByRole('switch', { name: /Bild der Stadt mitschicken/ });
    // Nicht vorausgewählt, damit „Mein Haus“ nicht unbemerkt mitgeht
    expect(city).not.toBeChecked();
    const address = within(dialog).getByRole('switch', { name: 'Adresse „Musterstraße 1“ mitschicken' });
    expect(address).not.toBeChecked();
    laterThanThreeSeconds();

    await userEvent.type(within(dialog).getByRole('textbox', { name: /Was stimmt nicht\?/ }), 'Die Brücke fehlt hier.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
    await within(dialog).findByText('Danke, ist angekommen.');

    const report = sent[0];
    expect(report?.image).toBeNull();
    expect(report?.fields).not.toHaveProperty('address');
    expect(report?.fields['context_view']).toBe('x 1.200 m, z -600 m, Abstand 600 m, Blick nach 40° (auf 100 m gerundet)');
    const everything = JSON.stringify(report?.fields);
    for (const secret of ['Musterstraße', '1234', '1.234', '567', '612', 'lod2']) {
      expect(everything).not.toContain(secret);
    }
  });

  it('sends address and exact view only with their own switch', async () => {
    setChosenHouse({ address: 'Musterstraße 1' });
    canvas = cityCanvas();
    const { sent } = mockFetch();
    const dialog = await openFromMenu();
    await userEvent.click(within(dialog).getByRole('switch', { name: 'Adresse „Musterstraße 1“ mitschicken' }));
    await userEvent.click(within(dialog).getByText('Das wird mitgeschickt'));
    expect(within(dialog).getByText('Adresse: Musterstraße 1.', { exact: false })).toBeInTheDocument();
    laterThanThreeSeconds();
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Was stimmt nicht\?/ }), 'Mein Dach hat keine Module.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
    await within(dialog).findByText('Danke, ist angekommen.');

    expect(sent[0]?.fields['address']).toBe('Musterstraße 1');
    expect(sent[0]?.fields['context_view']).toContain('auf den Meter genau');
  });

  it('leaves out what goes along when deselected', async () => {
    const { sent } = mockFetch();
    const dialog = await openFromMenu();
    await userEvent.click(within(dialog).getByText('Das wird mitgeschickt'));
    await userEvent.click(within(dialog).getByRole('switch', { name: 'Diese Angaben mitschicken' }));
    laterThanThreeSeconds();
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Was stimmt nicht\?/ }), 'Der Zug ist falsch.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
    await within(dialog).findByText('Danke, ist angekommen.');

    expect(Object.keys(sent[0]?.fields ?? {}).filter((key) => key.startsWith('context_'))).toEqual([]);
  });

  it('checks the fields before sending and shows the errors of the server', async () => {
    const { sent } = mockFetch({ status: 422, body: { errors: { name: 'Der Name darf keine Zeilenumbrüche oder Steuerzeichen enthalten.' } } });
    const dialog = await openFromMenu();
    const text = within(dialog).getByRole('textbox', { name: /Was stimmt nicht\?/ });
    await userEvent.type(text, 'Zu kurz');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
    expect(within(dialog).getByText('Bitte mindestens 10 Zeichen.')).toBeInTheDocument();
    expect(text).toHaveAttribute('aria-invalid', 'true');
    expect(text).toHaveFocus();
    expect(sent).toHaveLength(0);

    await userEvent.type(text, ' für die Prüfung');
    await userEvent.type(within(dialog).getByLabelText(/^E-Mail/), 'kaputt');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
    expect(within(dialog).getByText('Bitte eine gültige E-Mail-Adresse oder das Feld leer lassen.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^E-Mail/)).toHaveFocus();

    await userEvent.clear(within(dialog).getByLabelText(/^E-Mail/));
    laterThanThreeSeconds();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
    expect(await within(dialog).findByText('Der Name darf keine Zeilenumbrüche oder Steuerzeichen enthalten.')).toBeInTheDocument();
    expect(text).toHaveValue('Zu kurz für die Prüfung');
  });

  it('keeps the text after a failure and offers „Erneut versuchen“ and mailto', async () => {
    const { sent } = mockFetch({ status: 400, body: { error: 'Das Formular war zu lange offen. Bitte noch einmal senden.', token: 'neu.sig' } });
    const dialog = await openFromMenu();
    laterThanThreeSeconds();
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Was stimmt nicht\?/ }), 'Die Brücke fehlt hier.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));

    expect(await within(dialog).findByText('Das Formular war zu lange offen. Bitte noch einmal senden.')).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: /Was stimmt nicht\?/ })).toHaveValue('Die Brücke fehlt hier.');
    expect(within(dialog).getByRole('link', { name: 'E-Mail schreiben' }).getAttribute('href')).toMatch(/^mailto:thorsten@singoldlive\.de\?subject=/);
    laterThanThreeSeconds(20_000);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Erneut versuchen' }));
    await waitFor(() => expect(sent).toHaveLength(2));
    // Der zweite Versuch nimmt den neuen Stempel
    expect(sent[1]?.fields['token']).toBe('neu.sig');
  });

  it('says so when the network fails while sending', async () => {
    mockFetch('network');
    const dialog = await openFromMenu();
    laterThanThreeSeconds();
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Was stimmt nicht\?/ }), 'Die Brücke fehlt hier.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
    expect(await within(dialog).findByText('Die Meldung ließ sich gerade nicht verschicken.')).toBeInTheDocument();
  });

  it('does not even try without network', async () => {
    const { sent } = mockFetch();
    const dialog = await openFromMenu();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Was stimmt nicht\?/ }), 'Die Brücke fehlt hier.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));

    expect(within(dialog).getByText('Kein Netz: Die Meldung wurde nicht gesendet. Der Text bleibt hier stehen.')).toBeInTheDocument();
    expect(sent).toHaveLength(0);
    expect(within(dialog).getByRole('link', { name: 'E-Mail schreiben' })).toBeInTheDocument();
  });

  it('offers only „E-Mail schreiben“ without configuration', async () => {
    const { sent } = mockFetch(undefined, { ...META, report: { available: false, token: 't' } });
    const dialog = await openFromMenu();
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Was stimmt nicht\?/ }), 'Die Brücke fehlt hier.');

    expect(within(dialog).queryByRole('button', { name: 'Senden' })).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Eigenes Bild/)).not.toBeInTheDocument();
    const mail = within(dialog).getByRole('link', { name: 'E-Mail schreiben' });
    expect(new URL(mail.getAttribute('href') ?? '').searchParams.get('body')).toContain('Die Brücke fehlt hier.');
    expect(sent).toHaveLength(0);
  });

  it('asks before closing with started text, and Escape does not reach the card below', async () => {
    mockFetch();
    const outside = vi.fn();
    document.addEventListener('keydown', outside);
    const dialog = await openFromMenu();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

    // Leer: schließt ohne Frage
    await userEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
    expect(confirm).not.toHaveBeenCalled();
    expect(dialog).not.toHaveAttribute('open');
    // Fokus zurück zum Knopf des Menüs
    expect(screen.getByRole('button', { name: 'Menü öffnen' })).toHaveFocus();

    act(() => openReport());
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Was stimmt nicht\?/ }), 'Angefangen');
    await userEvent.keyboard('{Escape}');
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(confirm).toHaveBeenCalledWith('Die begonnene Meldung verwerfen?');
    expect(dialog).toHaveAttribute('open');
    expect(outside).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }));

    confirm.mockReturnValue(true);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Schließen' }));
    expect(dialog).not.toHaveAttribute('open');
    document.removeEventListener('keydown', outside);
  });

  it('comes from a card with what it is about and the way to OpenStreetMap', async () => {
    mockFetch();
    render(<ReportDialog />);
    act(() => openReport({ about: 'Ort: Stadtbücherei', osm: 'https://www.openstreetmap.org/note/new#map=19/48.1/10.7' }));
    const dialog = await screen.findByRole('dialog', { name: 'Fehler gefunden?' });
    expect(within(dialog).getByText('Betrifft: Ort: Stadtbücherei')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'In OpenStreetMap melden' })).toHaveAttribute('href', 'https://www.openstreetmap.org/note/new#map=19/48.1/10.7');
  });

  it('takes an own picture instead and refuses other types', async () => {
    canvas = cityCanvas();
    const { sent } = mockFetch();
    const shrunk = new Blob(['klein'], { type: 'image/jpeg' });
    const bitmap = { width: 4000, height: 3000, close: vi.fn() };
    vi.stubGlobal('createImageBitmap', vi.fn(() => Promise.resolve(bitmap)));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => callback(shrunk));
    const dialog = await openFromMenu();
    await within(dialog).findByRole('switch', { name: /Bild der Stadt/ });
    const input = within(dialog).getByLabelText(/Eigenes Bild stattdessen/);

    await userEvent.upload(input, new File(['gif'], 'foto.gif', { type: 'image/gif' }), { applyAccept: false });
    expect(within(dialog).getByText('Bitte ein Bild als JPEG, PNG oder WebP.')).toBeInTheDocument();

    await userEvent.upload(input, new File(['png'], 'karte.png', { type: 'image/png' }));
    await waitFor(() => expect(within(dialog).queryByText('Bitte ein Bild als JPEG, PNG oder WebP.')).not.toBeInTheDocument());
    expect(within(dialog).queryByRole('switch', { name: /Bild der Stadt/ })).not.toBeInTheDocument();
    laterThanThreeSeconds();
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Was stimmt nicht\?/ }), 'Siehe mein Bild bitte.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
    await within(dialog).findByText('Danke, ist angekommen.');
    expect(await sent[0]?.image?.text()).toBe('klein');
  });

  it('removes the own picture again', async () => {
    mockFetch();
    vi.stubGlobal('createImageBitmap', vi.fn(() => Promise.resolve({ width: 10, height: 10, close: vi.fn() })));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => callback(new Blob(['x'], { type: 'image/jpeg' })));
    const dialog = await openFromMenu();
    await userEvent.upload(within(dialog).getByLabelText(/Eigenes Bild mitschicken/), new File(['png'], 'karte.png', { type: 'image/png' }));
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Eigenes Bild entfernen' }));
    expect(within(dialog).queryByRole('button', { name: 'Eigenes Bild entfernen' })).not.toBeInTheDocument();
  });
});
