import { cleanName } from '../src/folders'
import { useFieldError } from './StatusNote'

// Use the same normalized name for validation, submit and the disabled state.
export function useFolderName(
  text: string,
  labels: ReadonlySet<string>,
  { current, reserved = [] }: { current?: string; reserved?: string[] } = {},
) {
  const name = cleanName(text)
  const key = name.toLowerCase()
  const duplicate = key !== current?.toLowerCase() && labels.has(key)
  const error = duplicate
    ? 'A folder with this name already exists'
    : reserved.includes(key) && 'This name is reserved for a library action'
  return { ...useFieldError(error), value: error ? '' : name }
}
