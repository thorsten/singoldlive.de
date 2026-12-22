import { ProsePage } from './ProsePage';
import { Brand } from '../components/stage/Brand';

export function ImprintPage() {
  return (
    <ProsePage title="Impressum">
      <h2>Angaben gemäß § 5 DDG</h2>
      <p>
        Thorsten Rinne
        <br />
        Hermann-Hesse-Straße 16
        <br />
        86830 Schwabmünchen
      </p>
      <h2>Kontakt</h2>
      <p>
        E-Mail: <a href="mailto:thorsten@singoldlive.de">thorsten@singoldlive.de</a>
      </p>
      <h2>Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV</h2>
      <p>Thorsten Rinne, Anschrift wie oben</p>
      <h2>Hinweis</h2>
      <p>
        <Brand /> ist ein privates Projekt aus Schwabmünchen und kein Angebot der Deutschen Bahn, der Bayerischen Regiobahn
        (BRB) oder der Stadt Schwabmünchen.
      </p>
    </ProsePage>
  );
}
