/**
 * Wortmarke „SingoldLive“ mit fettem „Live“. In der Schrift der Überschriften steht „Singold“ dazu im normalen Schnitt
 * (font-normal am umgebenden Element); im Fließtext erbt es den Schnitt des Absatzes. Dasselbe Markup steht in
 * templates/_live_hero.html.twig und frontend/e2e/server.mjs.
 */
export function Brand() {
  return (
    <>
      Singold<b className="font-bold">Live</b>
    </>
  );
}
