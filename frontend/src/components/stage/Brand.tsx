/**
 * Wortmarke „SingoldLive“ mit fettem „Live“. In der Schrift der Überschriften steht „Singold“ dazu im normalen Schnitt
 * (font-normal am umgebenden Element); im Fließtext erbt es den Schnitt des Absatzes. Ein eigenes <span> hält beide
 * Teile zusammen: Ohne es wären „Singold“ und „Live“ in einer Flex-Zeile mit gap zwei Elemente mit Lücke. Dasselbe
 * Markup steht in templates/_live_hero.html.twig und frontend/e2e/server.mjs.
 */
export function Brand() {
  return (
    <span>
      Singold<b className="font-bold">Live</b>
    </span>
  );
}
