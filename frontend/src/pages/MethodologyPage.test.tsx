import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MethodologyPage } from './MethodologyPage';

describe('MethodologyPage', () => {
  it('explains the bus stops, the gap of the on-demand bus and the source', () => {
    render(<MethodologyPage />);
    const heading = screen.getByRole('heading', { name: 'Bushaltestellen' });
    expect(heading).toHaveAttribute('id', 'haltestellen');
    const text = document.body.textContent ?? '';
    expect(text).toContain('Fahrplan abgelaufen');
    expect(text).toContain('Lücke: Die eigenen Haltepunkte des AktiVVo');
    expect(text).toContain('Buslinien: Augsburger Verkehrs- und Tarifverbund GmbH (AVV)');
  });
});
