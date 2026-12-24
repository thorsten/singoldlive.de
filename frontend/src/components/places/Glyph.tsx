import { glyphOf } from '../../places/glyphs';
import { groupsOf, type Group } from '../../places/pois';

/** Zeichen einer Art im Chip, wie auf dem Schild in der Stadt (places/glyphs.ts, feste SVG-Texte ohne Daten) */
export function Glyph({ kind, group = null, className = '' }: { kind: string; group?: Group | null; className?: string }) {
  const svg = glyphOf(kind, group ?? groupsOf(kind)[0] ?? 'shopping');
  return <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-md bg-panel-raise text-panel-ink ${className}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}
