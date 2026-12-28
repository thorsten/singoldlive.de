import { useEffect, useMemo, useState, type Ref } from 'react';
import type { PoiSignInput } from '../../engine/poiSigns';
import { inGroup, loadPois, poiName, type Group, type Poi } from '../../places/pois';
import { entries, signsOf } from '../../places/status';
import { PlacesList } from './PlacesList';
import { PoiCard } from './PoiCard';

export type PlacesView = { kind: 'list'; at: readonly string[] | null } | { kind: 'poi'; id: string; back: boolean };

export interface PlacesFeatureProps {
  view: PlacesView;
  group: Group | null;
  onlyOpen: boolean;
  now: Date;
  /** Gemerktes Haus; sonst zählt die Entfernung von centre (Bildmitte beim Öffnen) */
  home: { x: number; z: number } | null;
  centre: { x: number; z: number } | null;
  cardRef?: Ref<HTMLElement> | undefined;
  onGroup: (group: Group | null) => void;
  onOnlyOpen: (onlyOpen: boolean) => void;
  /** Ort gewählt (Liste): Die Seite fliegt hin und öffnet seine Karte */
  onOpen: (poi: Pick<Poi, 'id' | 'x' | 'z'>) => void;
  onList: (at: readonly string[] | null) => void;
  onClose: () => void;
  onWalk: (to: { name: string; x: number; z: number }) => void;
  /** Schilder für die Stadt; null: kein Filter */
  onSigns: (signs: readonly PoiSignInput[] | null) => void;
  /** „Wann habe ich Sonne?“ aus der Karte eines Orts */
  onSun?: (() => void) | undefined;
}

/**
 * Filter „Orte“ als eigenes Paket (React.lazy in HomePage): lädt pois-osm.json und die Rechnung der Öffnungszeiten erst
 * beim ersten Öffnen. Zeigt die Liste oder die Karte eines Orts und meldet der Seite die Schilder der gewählten Gruppe.
 * Ohne Gruppe (oder nach dem Schließen) meldet es null: kein Schild in der Stadt.
 */
export function PlacesFeature(props: PlacesFeatureProps) {
  const { view, group, onlyOpen, now, home, centre, onSigns } = props;
  const [pois, setPois] = useState<Poi[] | null>(null);
  useEffect(() => {
    let current = true;
    void loadPois().then((loaded) => current && setPois(loaded));
    return () => {
      current = false;
    };
  }, []);

  const from = home ?? centre ?? { x: 0, z: 0 };
  const list = useMemo(() => (pois === null ? [] : entries(pois, group, onlyOpen, now, from)), [pois, group, onlyOpen, now, from.x, from.z]);
  const signs = useMemo(() => (group === null || pois === null ? null : signsOf(list, group)), [list, group, pois]);
  useEffect(() => onSigns(signs), [signs, onSigns]);
  useEffect(() => () => onSigns(null), [onSigns]);

  if (view.kind === 'poi') {
    const poi = pois?.find((entry) => entry.id === view.id);
    if (poi === undefined) {
      return null;
    }
    return (
      <PoiCard
        cardRef={props.cardRef}
        poi={poi}
        now={now}
        onClose={props.onClose}
        onBack={view.back ? () => props.onList(null) : null}
        onWalk={() => props.onWalk({ name: poiName(poi), x: poi.x, z: poi.z })}
        onSun={props.onSun}
      />
    );
  }
  const at = view.at === null ? null : new Set(view.at);
  return (
    <PlacesList
      cardRef={props.cardRef}
      entries={at === null ? list : list.filter((entry) => at.has(entry.poi.id))}
      all={pois === null ? [] : pois.filter((poi) => group === null || inGroup(poi, group))}
      group={group}
      onlyOpen={onlyOpen}
      from={home === null ? 'centre' : 'home'}
      at={view.at}
      now={now}
      loading={pois === null}
      onGroup={props.onGroup}
      onOnlyOpen={props.onOnlyOpen}
      onChoose={props.onOpen}
      onAll={() => props.onList(null)}
      onClose={props.onClose}
    />
  );
}

export default PlacesFeature;
