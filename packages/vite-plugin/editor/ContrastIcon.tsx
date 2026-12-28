// Phosphor circle-half-fill, cropped to match Lucide's optical size. See PHOSPHOR-LICENSE.txt.
export function ContrastIcon({ next }: { next: 'light' | 'dark' }) {
  return (
    <svg aria-hidden="true" viewBox="16 16 224 224" fill="currentColor">
      <path
        transform={next === 'dark' ? 'rotate(180 128 128)' : undefined}
        d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24ZM40,128a88.1,88.1,0,0,1,88-88V216A88.1,88.1,0,0,1,40,128Z"
      />
    </svg>
  )
}
