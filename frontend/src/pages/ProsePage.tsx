import type { ReactNode } from 'react';

/** Rahmen für Textseiten (Impressum, Datenschutz) */
export function ProsePage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <div className="bg-hero pb-16 pt-6 text-white">
        <div className="container-page">
          <h1 className="font-display text-4xl font-bold sm:text-5xl">{title}</h1>
        </div>
      </div>
      <div className="container-page -mt-10">
        <article className="card max-w-3xl space-y-4 [&_a]:text-link [&_a]:underline [&_h2]:pt-4 [&_h2]:text-h2 [&_h2]:font-bold">
          {children}
        </article>
      </div>
    </>
  );
}
