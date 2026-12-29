import type { ComponentType, ReactNode, ButtonHTMLAttributes } from 'react'

type Change<T> = { value: T; onChange(value: T): void }
type Label = { label: string; changed?: boolean }
export type SliderProps = Label & Change<number> & {
  min: number; max: number; step: number; unit?: string; original?: number
}

/** A trusted site module renders in the editor's React tree. The shell owns persistence. */
export interface PanelProps {
  value: unknown
  saved: unknown
  disabled: boolean
  onChange(next: unknown): void
  ui: {
    Section: ComponentType<{ label: string; heading?: ReactNode; expanded?: boolean; changed?: boolean; children: ReactNode }>
    Button: ComponentType<ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'outline' | 'ghost'; size?: 'icon' }>
    Text: ComponentType<Label & Change<string>>
    Color: ComponentType<Label & Change<string>>
    Slider: ComponentType<SliderProps>
    Toggle: ComponentType<Label & Change<boolean>>
    Choice: ComponentType<Label & Change<string> & { options: readonly string[]; optionLabel?(key: string): string }>
    Segments: ComponentType<{ label: string; options: readonly string[]; optionLabel?(key: string): string } & Change<string>>
    Sortable: ComponentType<{ items: string[]; name(id: string): string; onChange(ids: string[]): void
      children(id: string, grip: ReactNode): ReactNode }>
  }
}
