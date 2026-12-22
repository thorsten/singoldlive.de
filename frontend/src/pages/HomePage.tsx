/**
 * Platzhalter bis zur 3D-Stadt (docs/PLAN.md Phase 0). Keine Zahlen: Es gibt noch keine Live-Daten.
 */
export function HomePage() {
  return (
    <div className="bg-hero pb-20 pt-10 text-white">
      <div className="container-page max-w-3xl space-y-6">
        <h1 className="font-display text-4xl font-bold sm:text-5xl">Schwabmünchen, live in 3D</h1>
        <p className="text-lg text-hero-muted">
          Hier entsteht eine lebendige Miniatur der Stadt: Züge fahren ein, wenn sie wirklich kommen, Solardächer leuchten,
          wenn die Sonne Strom macht, Ladesäulen zeigen, ob sie frei sind, und es schneit, wenn es schneit.
        </p>
        <p className="text-hero-muted">Die Seite ist im Aufbau. Noch sind hier keine Daten zu sehen.</p>
      </div>
    </div>
  );
}
