import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { RadarResponse } from '../../engine/radar';
import { fixture } from '../../test/api';
import { RadarMap } from './RadarMap';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Antwort von /api/radar aus dem Backend; die Front dahinter ist selbst gebaut (e2e/fixtures/README.md) */
const front = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'e2e', 'fixtures', 'radar-front.json'), 'utf8')) as RadarResponse;
const RUN = Date.parse('2026-12-21T18:15:00+00:00');

describe('RadarMap', () => {
  it('starts at now with the measurement, the sentence, the places and the legend', () => {
    render(<RadarMap response={front} loading={false} outlook="Regen in etwa 15 Minuten." now={RUN + 60_000} />);

    expect(screen.getByText('Regen in etwa 15 Minuten.')).toBeInTheDocument();
    const map = screen.getByRole('img', { name: /^Radarkarte, Messung, 19:15 Uhr, jetzt\. Niederschlag auf 44 % der Karte, vor allem im Westen/ });
    expect(map).toHaveTextContent('Augsburg');
    expect(map).toHaveTextContent('Landsberg am Lech');
    expect(map).toHaveTextContent('Schwabmünchen');
    expect(map.querySelectorAll('path').length).toBeGreaterThan(1);
    expect(screen.getByText('Messung, 19:15 Uhr, jetzt:')).toBeInTheDocument();
    expect(screen.getByText('mm je Stunde ab')).toBeInTheDocument();
    expect(screen.getAllByRole('definition').map((item) => item.textContent)).toEqual(['0,25', '1', '2,5', '5', '10', '25', '50']);
    expect(screen.getByText(/Radardaten: Deutscher Wetterdienst, bearbeitet, über Bright Sky\./)).toBeInTheDocument();
  });

  it('moves through the pictures with the slider and labels the forecast', () => {
    render(<RadarMap response={front} loading={false} outlook={null} now={RUN} />);

    const slider = screen.getByRole('slider', { name: /Zeit der Radarkarte/ });
    expect(slider).toHaveAttribute('min', '0');
    expect(slider).toHaveAttribute('max', '30');
    expect(slider).toHaveValue('6');
    expect(slider).toHaveAttribute('aria-valuetext', '19:15 Uhr, jetzt, Messung');

    fireEvent.change(slider, { target: { value: '30' } });
    expect(screen.getByRole('img', { name: /^Radarkarte, Vorhersage, 21:15 Uhr, in 120 Minuten\./ })).toBeInTheDocument();
    expect(screen.getAllByText('Vorhersage').length).toBeGreaterThan(0);

    fireEvent.change(slider, { target: { value: '0' } });
    expect(screen.getByRole('img', { name: /^Radarkarte, Messung, 18:45 Uhr, vor 30 Minuten\./ })).toBeInTheDocument();
  });

  it('says so when the radar has nothing current', () => {
    const { rerender } = render(<RadarMap response={null} loading outlook={null} now={RUN} />);
    expect(screen.getByText('Radarbilder laden …')).toBeInTheDocument();

    rerender(<RadarMap response={null} loading={false} outlook={null} now={RUN} />);
    expect(screen.getByText('Keine aktuellen Radardaten.')).toBeInTheDocument();

    rerender(<RadarMap response={fixture<RadarResponse>('/api/radar')} loading={false} outlook={null} now={RUN} />);
    expect(screen.getByText('Keine aktuellen Radardaten.')).toBeInTheDocument();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  });

  it('names the reach when no picture shows anything', () => {
    const empty = btoa(String.fromCharCode(...new Uint8Array(81 * 81)));
    render(<RadarMap response={{ ...front, frames: front.frames.map((frame) => ({ ...frame, levels: empty })) }} loading={false} outlook={null} now={RUN} />);
    expect(screen.getByText('Kein Niederschlag im Umkreis von etwa 37 km.')).toBeInTheDocument();
  });
});
