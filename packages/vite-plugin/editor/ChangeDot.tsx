export function ChangeDot({ changed }: { changed?: boolean | undefined }) {
  return changed ? <span className="change-dot" aria-hidden="true" /> : null
}
