/** The git commit this build came from, so a tester can say which one they played. Set in vite.config.ts. */
declare const __BUILD__: string;
export const BUILD: string = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';
