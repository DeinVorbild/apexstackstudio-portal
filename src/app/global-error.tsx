"use client";

/**
 * Letzte Rettung, wenn selbst der Rahmen nicht lädt (dann gibt es auch keine Übersetzungen):
 * ein kurzer Satz in den drei Sprachen und ein Knopf zum Neuladen. Ohne Stylesheet lesbar.
 */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="sr-Latn-ME">
      <body>
        <main>
          <h1>Nešto nije u redu</h1>
          <p lang="sr-Latn-ME">Stranica se nije učitala. Pokušaj ponovo.</p>
          <p lang="en">The page did not load. Try again.</p>
          <p lang="de">Die Seite wurde nicht geladen. Bitte versuchen Sie es noch einmal.</p>
          <button type="button" onClick={() => reset()}>
            Pokušaj ponovo · Try again · Noch einmal versuchen
          </button>
        </main>
      </body>
    </html>
  );
}
