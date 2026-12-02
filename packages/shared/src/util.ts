/** Small helpers for reading untyped JSON (transcript lines, settings files, hook payloads). */

export type Obj = Record<string, unknown>

export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The string, or undefined if it is not a string or is empty. */
export const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined)

/** Forward slashes and no trailing slash, so Windows and POSIX paths compare the same way. */
export const slashPath = (p: string): string => p.replace(/\\/g, '/').replace(/\/+$/, '')
