// JSON.parse returns any. Require each reader to narrow the result before use.
export const parseJson = (text: string): unknown => JSON.parse(text)
export const object = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
export const array = (v: unknown): v is unknown[] => Array.isArray(v)
export const text = (v: unknown): v is string => typeof v === 'string'
