/** Läuft einmal beim Start des Servers. */
export async function register(): Promise<void> {
  // Genau diese Form (Bedingung um den Import) braucht Next, damit der Node-Teil nicht in die
  // Edge-Variante gebündelt wird.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { checkConfig } = await import("./server/startup");
    checkConfig();
  }
}
