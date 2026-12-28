import { Globe } from 'lucide-react'

export const frontPageLabel = 'Front page'

export function PagePath({ path }: { path: string }) {
  return path === '/' ? (
    <span className="front-page-label">
      <Globe aria-hidden="true" />
      {frontPageLabel}
    </span>
  ) : path
}
