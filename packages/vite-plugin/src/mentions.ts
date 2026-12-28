export type Mention = { file: string; excluded: boolean } & (
  | { role: 'selection' | 'order'; field: string; index: number }
  | { role: 'link'; field: string; index?: number; hidden: false }
  | { role: 'link'; line: number; hidden: boolean }
)
