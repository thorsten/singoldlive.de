import { useEffect, useMemo, useState } from 'react';
import { decodeRadar, type RadarResponse } from '../../engine/radar';
import { ORIGIN } from '../../engine/geo';
import { clock } from '../../lib/format';
import { describeFrame, frameIndexAt, LEVEL_COLORS, levelPaths, MAP_PLACES, mapPoint, relativeTime } from './radarMapData';

const number = (value: number): string => String(value).replace('.', ',');

/**
 * Radarkarte in der Ansicht „Himmel“ (docs/PLAN.md Phase 9): der Umkreis der Stadt aus /api/radar, Norden oben,
 * Schwabmünchen in der Mitte, Augsburg und Landsberg am Lech als Punkte. Der Schieber geht durch die Bilder von einer
 * halben Stunde zurück bis zwei Stunden voraus und ändert nur die Karte, nicht die Stadt. Über der Karte steht ihr
 * Inhalt als Satz. Ohne brauchbare Antwort steht dort, dass aktuelle Radardaten fehlen.
 */
export function RadarMap({ response, loading, outlook, now }: { response: RadarResponse | null; loading: boolean; outlook: string | null; now: number }) {
  const field = useMemo(() => decodeRadar(response), [response]);
  const [chosen, setChosen] = useState<number | null>(null);
  // Neue Bilder: wieder bei jetzt beginnen
  useEffect(() => setChosen(null), [field]);

  if (response === null && loading) {
    return <p className="mt-2 text-sm text-panel-soft">Radarbilder laden …</p>;
  }
  if (response === null || field === null) {
    return <p className="mt-2 text-sm">Keine aktuellen Radardaten.</p>;
  }
  const index = Math.min(field.frames.length - 1, chosen ?? frameIndexAt(field, now));
  const frame = field.frames[index];
  if (frame === undefined) {
    return <p className="mt-2 text-sm">Keine aktuellen Radardaten.</p>;
  }
  const sentence = describeFrame(field, frame, response.levelsMmH);
  const kind = frame.forecast ? 'Vorhersage' : 'Messung';
  const when = `${clock(new Date(frame.time).toISOString())} Uhr, ${relativeTime(frame.time, now)}`;
  const town = mapPoint(field, ORIGIN.lon, ORIGIN.lat);
  const paths = levelPaths(frame.levels, field.width, field.height);

  return (
    <div className="mt-2 text-sm">
      {outlook === null ? null : <p className="font-bold">{outlook}</p>}
      <p aria-live="polite" className="mt-1">
        <span className="font-bold">
          {kind}, {when}:
        </span>{' '}
        {sentence}
      </p>
      <svg
        role="img"
        aria-label={`Radarkarte, ${kind}, ${when}. ${sentence}`}
        viewBox={`0 0 ${field.width} ${field.height}`}
        className="mt-2 aspect-square w-full max-w-[300px] rounded-[10px] border border-panel-line bg-panel-field"
      >
        <g shapeRendering="crispEdges">
          {paths.map((path, level) => (path === '' ? null : <path key={LEVEL_COLORS[level]} d={path} fill={LEVEL_COLORS[level]} />))}
        </g>
        <text x={field.width / 2} y={4.4} textAnchor="middle" fontSize={3.6} fill="var(--color-panel-soft)">
          N
        </text>
        {MAP_PLACES.map((place) => {
          const point = mapPoint(field, place.lon, place.lat);
          // Passt der Name rechts nicht mehr auf die Karte, steht er links vom Punkt
          const left = point.x + 2.4 + place.name.length * 1.9 > field.width;
          return (
            <g key={place.name}>
              <circle cx={point.x} cy={point.y} r={1.3} fill="var(--color-panel-ink)" stroke="var(--color-panel)" strokeWidth={0.6} />
              <text x={left ? point.x - 2.4 : point.x + 2.4} y={point.y + 1.3} textAnchor={left ? 'end' : 'start'} fontSize={3.6} fill="var(--color-panel-ink)" stroke="var(--color-panel)" strokeWidth={0.9} paintOrder="stroke">
                {place.name}
              </text>
            </g>
          );
        })}
        <circle cx={town.x} cy={town.y} r={2.2} fill="none" stroke="var(--color-panel)" strokeWidth={1.6} />
        <circle cx={town.x} cy={town.y} r={2.2} fill="none" stroke="var(--color-lime)" strokeWidth={0.8} />
        <text x={town.x + 3.4} y={town.y + 1.3} fontSize={3.6} fontWeight={700} fill="var(--color-panel-ink)" stroke="var(--color-panel)" strokeWidth={0.9} paintOrder="stroke">
          Schwabmünchen
        </text>
      </svg>
      <label className="mt-2 block">
        <span className="flex justify-between gap-2">
          <span>Zeit der Radarkarte</span>
          <span className={frame.forecast ? 'rounded-full bg-lime px-2 font-bold text-panel' : 'font-bold'}>{kind}</span>
        </span>
        <input
          type="range"
          min={0}
          max={field.frames.length - 1}
          step={1}
          value={index}
          aria-valuetext={`${when}, ${kind}`}
          onChange={(event) => setChosen(Number(event.target.value))}
          className="mt-1 min-h-11 w-full accent-lime"
        />
      </label>
      <dl className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-panel-soft">
        <dt>mm je Stunde ab</dt>
        {response.levelsMmH.slice(0, LEVEL_COLORS.length).map((bound, level) => (
          <dd key={bound} className="flex items-center gap-1">
            <span aria-hidden="true" className="inline-block size-3 rounded-[3px] border border-panel-line" style={{ backgroundColor: LEVEL_COLORS[level] }} />
            {number(bound)}
          </dd>
        ))}
      </dl>
      <p className="mt-1.5 text-xs text-panel-soft">
        Das Radar misst in der Höhe; nicht jeder Tropfen kommt unten an. Die Vorhersage schreibt den Regen fort und kann Schauer verpassen. Radardaten: Deutscher
        Wetterdienst, bearbeitet, über Bright Sky.
      </p>
    </div>
  );
}
