import { useEffect } from 'react';
import portrait from '../assets/thorsten-rinne.webp';
import { Sources } from '../components/layout/Sources';
import { Brand } from '../components/stage/Brand';
import { openReport } from '../report/report';
import { ProsePage } from './ProsePage';
import { ExternalLink } from '../components/ExternalLink';

/**
 * „Über das Projekt“: warum es die Seite gibt, wer sie betreibt, die Geschwister, der Quellcode und die vollständige
 * Liste der Quellen (#quellen; das Menü und /methodik verlinken dorthin). Text nach dem Auftrag des Betreibers vom
 * 26.12.2026 (docs/DECISIONS.md); über ihn steht hier nur, was er selbst genannt hat. Die Seite lädt als eigenes
 * Stück (App.tsx), damit Text und Bild nicht im Bündel der Startseite liegen.
 */
export default function AboutPage() {
  // Das Stück der Seite kommt erst nach dem ersten Bild: Den Sprung zu #quellen holt die Seite selbst nach
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id !== '') {
      document.getElementById(id)?.scrollIntoView?.();
    }
  }, []);

  return (
    <ProsePage title="Über das Projekt">
      <p>
        <Brand /> zeigt Schwabmünchen in 3D, so wie es gerade ist: Züge, Solarstrom, freie Ladesäulen, Wetter und was geöffnet
        hat. Was davon gemessen, geschätzt oder nur gezeichnet ist, steht unter <a href="/methodik">Methodik</a>.
      </p>

      <h2>Warum es das gibt</h2>
      <p>
        Über unsere Stadt gibt es viele öffentliche Daten. Sie stecken aber in Registern, Tabellen und Schnittstellen, in die
        kaum jemand hineinschaut. Ich möchte sie sinnvoll aufbereiten und so zeigen, dass alle Bürgerinnen und Bürger etwas
        davon haben: verständlich, kostenlos und ohne Anmeldung.
      </p>

      <h2>Über mich</h2>
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6">
        <img src={portrait} alt="Thorsten Rinne" width={160} height={160} loading="lazy" className="size-40 shrink-0 rounded-full object-cover" />
        <p>
          Ich bin Thorsten Rinne, wohne in Schwabmünchen und entwickle beruflich Software. <Brand /> betreibe ich privat und
          ohne Werbung. Hinweise, Fehler und Ideen nehme ich gern an: über{' '}
          <button
            type="button"
            className="-my-2.5 inline-block py-2.5 text-link underline"
            onClick={(event) => openReport({ returnFocus: event.currentTarget })}
          >
            „Fehler gefunden?“
          </button>{' '}
          oder per <a href="mailto:thorsten@singoldlive.de">E-Mail</a>.
        </p>
      </div>

      <h2>Die Geschwister</h2>
      <ul className="list-disc space-y-1 pl-6">
        <li>
          <ExternalLink href="https://singoldstrom.de">SingoldStrom</ExternalLink>: wie viel Sonnenstrom die Stadt gerade erzeugt und wo E-Autos laden
          können.
        </li>
        <li>
          <ExternalLink href="https://singoldtakt.de">SingoldTakt</ExternalLink>: welche Züge am Bahnhof verlässlich sind und welche nicht.
        </li>
      </ul>

      <h2>Quellcode</h2>
      <p>
        <Brand /> ist Open Source unter der MIT-Lizenz:{' '}
        <ExternalLink href="https://github.com/thorsten/singoldlive.de">github.com/thorsten/singoldlive.de</ExternalLink>. Den Code habe ich mit Claude
        Code gebaut, einem KI-Assistenten von Anthropic fürs Programmieren. Was gebaut wird, welche Daten einfließen und was
        veröffentlicht wird, entscheide ich selbst.
      </p>

      <h2 id="quellen" className="scroll-mt-4">
        Quellen
      </h2>
      <Sources />

      <p>Ein privates Projekt. Kein Angebot der Bahn, der BRB oder der Stadt.</p>
    </ProsePage>
  );
}
