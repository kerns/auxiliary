// The site owns its content shape. A layout only names fields from it.
export type Story = {
  title: string
  intro: string
  date: string
  section: string
  featured: boolean
  badge: string
}
export type FieldName = keyof Story
export type BooleanFieldName = {
  [K in FieldName]: Story[K] extends boolean ? K : never
}[FieldName]
export type Width = 'full' | 'half' | 'third'
export type Placement<K extends string = FieldName> = {
  field: K
  width: Width
  when?: K
}
export type Group<K extends string> = { label?: string; fields: Placement<K>[] }

export type Layout = {
  label: string
  groups: Group<FieldName>[]
}

const compact: Layout = {
  label: 'Compact',
  groups: [
    {
      fields: [
        { field: 'title', width: 'full' },
        { field: 'date', width: 'half' },
        { field: 'section', width: 'half' },
        { field: 'intro', width: 'full' },
        { field: 'featured', width: 'half' },
        { field: 'badge', width: 'half', when: 'featured' },
      ],
    },
  ],
}

const grouped: Layout = {
  label: 'Grouped',
  groups: [
    {
      label: 'Story',
      fields: [
        { field: 'title', width: 'full' },
        { field: 'intro', width: 'full' },
      ],
    },
    {
      label: 'Details',
      fields: [
        { field: 'section', width: 'half' },
        { field: 'featured', width: 'half' },
        { field: 'badge', width: 'full', when: 'featured' },
        { field: 'date', width: 'full' },
      ],
    },
  ],
}

export const layouts = { compact, grouped }
export type LayoutName = keyof typeof layouts

// Text to paste back into this file. Nothing reads or runs it here.
export function definition(name: LayoutName, { label, groups }: Layout) {
  const quote = (text: string) => JSON.stringify(text)
  return [
    `const ${name}: Layout = {`,
    `  label: ${quote(label)},`,
    '  groups: [',
    ...groups.flatMap((group) => [
      '    {',
      ...(group.label ? [`      label: ${quote(group.label)},`] : []),
      '      fields: [',
      ...group.fields.map(
        ({ field, width, when }) =>
          `        { field: ${quote(field)}, width: ${quote(width)}${when ? `, when: ${quote(when)}` : ''} },`,
      ),
      '      ],',
      '    },',
    ]),
    '  ],',
    '}',
  ].join('\n')
}
