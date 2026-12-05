/** Reads a required env var; the error names the key so a missing setup step is obvious. */
export function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set. Add it to .env locally and to the Vercel project env vars.`);
  return v;
}

/** Public origin the scheduler calls back to, e.g. https://developer-coding-tricks.vercel.app */
export const baseUrl = () => need("CONNECTOR_BASE_URL").replace(/\/$/, "");

export const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v27.0"; // latest in Meta's docs, Dec 2026
