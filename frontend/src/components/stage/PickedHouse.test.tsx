import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PickedHouse, resetAddressCache } from './PickedHouse';

const addressFiles = vi.hoisted(() => ({ fail: false }));
vi.mock('../../search/addressIndex', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../search/addressIndex')>();
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const read = (name: string) =>
    JSON.parse(readFileSync(join(__dirname, '..', '..', '..', '..', 'public', 'city', name), 'utf8')) as Parameters<typeof original.buildIndex>[0][number];
  return {
    ...original,
    loadAddresses: () =>
      addressFiles.fail ? Promise.reject(new Error('offline')) : Promise.resolve(original.buildIndex([read('addresses-lod2.json'), read('addresses-osm.json')])),
  };
});

describe('PickedHouse', () => {
  it('shows address and height of a clicked house and closes again', async () => {
    resetAddressCache();
    const user = userEvent.setup();
    const onClose = vi.fn();
    // Erster Eintrag in addresses-lod2.json: Adolph-Kolping-Straße 1, Gebäude 46 der LoD2-Kachel x0z-2
    const { rerender } = render(<PickedHouse pick={{ set: 'lod2', i: 0, j: -2, index: 46, height: 8.44, estimated: false }} onClose={onClose} />);
    expect(screen.getByText('Haus')).toBeInTheDocument();
    expect(await screen.findByText('Adolph-Kolping-Straße 1')).toBeInTheDocument();
    expect(screen.getByText('8,4 m hoch')).toBeInTheDocument();

    rerender(<PickedHouse pick={{ set: 'osm', i: 9, j: 9, index: 0, height: 6, estimated: true }} onClose={onClose} />);
    expect(await screen.findByText('Ohne Adresse')).toBeInTheDocument();
    expect(screen.getByText('etwa 6,0 m hoch (geschätzt)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Auswahl schließen' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('plans a way from or to the house, also without an address', async () => {
    resetAddressCache();
    const user = userEvent.setup();
    const onRoute = vi.fn();
    const { rerender } = render(<PickedHouse pick={{ set: 'lod2', i: 0, j: -2, index: 46, height: 8.44, estimated: false }} onClose={vi.fn()} onRoute={onRoute} />);
    await screen.findByText('Adolph-Kolping-Straße 1');
    await user.click(screen.getByRole('button', { name: 'Zum Bahnhof' }));
    expect(onRoute).toHaveBeenLastCalledWith('station', expect.objectContaining({ label: 'Adolph-Kolping-Straße 1' }));
    rerender(<PickedHouse pick={{ set: 'osm', i: 9, j: 9, index: 0, height: 6, estimated: true, x: 12, z: 34 }} onClose={vi.fn()} onRoute={onRoute} />);
    await screen.findByText('Ohne Adresse');
    await user.click(screen.getByRole('button', { name: 'Hierher' }));
    expect(onRoute).toHaveBeenLastCalledWith('to', { label: 'Haus ohne Adresse', x: 12, z: 34 });
  });

  it('names the plants whose modules lie on the roof', async () => {
    resetAddressCache();
    // Zwei echte Anlagen aus /api/plants (tests/Fixtures/sources), die dritte selbst gebaut ohne Name und Datum
    const plants = [
      { id: 'a', kw: 287, name: 'Kern Liebers Schwabmünchen GmbH', commissioned: '2016-09' },
      { id: 'b', kw: 44.2, name: 'Kern Liebers Schwabmünchen GmbH', commissioned: '2016-09' },
      { id: 'c', kw: 12, name: null, commissioned: null },
    ];
    render(<PickedHouse pick={{ set: 'lod2', i: 0, j: -1, index: 8, height: 9.2, estimated: false, plants }} onClose={vi.fn()} />);
    const items = (await screen.findAllByRole('listitem')).map((item) => item.textContent);
    expect(items).toEqual([
      'Kern Liebers Schwabmünchen GmbH: 287 kW Solar, in Betrieb seit September 2016',
      'Kern Liebers Schwabmünchen GmbH: 44,2 kW Solar, in Betrieb seit September 2016',
      'Solaranlage: 12 kW Solar',
    ]);
    expect(screen.getByText(/Quelle: Marktstammdatenregister/)).toBeInTheDocument();
  });

  it('keeps the height when the addresses cannot be loaded', async () => {
    resetAddressCache();
    addressFiles.fail = true;
    render(<PickedHouse pick={{ set: 'lod2', i: 0, j: 0, index: 0, height: 12, estimated: false }} onClose={() => undefined} />);
    await waitFor(() => expect(screen.getByText('12,0 m hoch')).toBeInTheDocument());
    expect(screen.getByText('Haus')).toBeInTheDocument();
    addressFiles.fail = false;
  });
});
