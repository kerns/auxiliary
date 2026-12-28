// Adapted from the shadcn/ui Base Nova input. Styling lives in the editor frame.
import type { ComponentProps } from 'react'
import { Input as InputPrimitive } from '@base-ui/react/input'

export function Input(props: ComponentProps<typeof InputPrimitive>) {
  return <InputPrimitive data-slot="input" {...props} />
}
