// La plantilla de escritorio del motor es CommonJS sin tipos: lo que se usa de ella.
declare module 'tenfold-engine/desktop/main.cjs' {
  export const DEFAULT_CSP: string;
  export const DEFAULT_TEXT: Record<string, string>;
  export function createServe(dist: string, opts?: { csp?: string | false }): (request: Request) => Promise<Response>;
}
