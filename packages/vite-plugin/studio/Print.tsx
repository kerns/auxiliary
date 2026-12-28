// Original paper-cut scenes keep the fixture self-contained at every thumbnail size.
type PrintData = { id: string; title: string; group: string; colors: string[] }
export const prints: [PrintData, ...PrintData[]] = [
  {
    id: 'north-head',
    title: 'North head',
    group: 'Coast',
    colors: ['#f4c791', '#ed552d', '#759aa1', '#285c69', '#132f39'],
  },
  {
    id: 'low-water',
    title: 'Low water',
    group: 'Coast',
    colors: ['#edd3bd', '#ea795c', '#b6a99b', '#8b6356', '#573735'],
  },
  {
    id: 'night-crossing',
    title: 'Night crossing',
    group: 'Islands',
    colors: ['#234f65', '#f5e8b3', '#63909e', '#14394b', '#0e2638'],
  },
  {
    id: 'green-cape',
    title: 'Green cape',
    group: 'Islands',
    colors: ['#eadba6', '#e09d45', '#84aba3', '#377064', '#1b3d39'],
  },
  {
    id: 'cold-morning',
    title: 'Cold morning',
    group: 'Coast',
    colors: ['#cad9df', '#faf6e9', '#93aeba', '#4e7187', '#1e394f'],
  },
  {
    id: 'red-island',
    title: 'Red island',
    group: 'Islands',
    colors: ['#ef9779', '#fbd684', '#c47155', '#863c39', '#3c2734'],
  },
]

export function Print({ index, alt, crop }: { index: number; alt?: string | undefined; crop?: string | undefined }) {
  const print = prints[index]
  if (!print) return null
  const {
    title,
    colors: [sky, sun, water, rock, ink],
  } = print
  const reverse = index % 2 === 1
  const tower = index % 3 === 0
  return (
    <svg
      viewBox="0 0 640 386"
      role={alt === '' ? 'presentation' : 'img'}
      aria-label={alt ?? title}
      data-crop={crop}
      preserveAspectRatio="xMidYMid slice"
    >
      <rect width="640" height="386" fill={sky} />
      <g transform={reverse ? 'translate(640 0) scale(-1 1)' : undefined}>
        <circle cx={442 - index * 23} cy={131 + index * 11} r={64 + index * 4} fill={sun} />
        <path
          d="M0 164Q65 139 98 144T204 161L257 157 336 182 402 193 471 185 523 172 550 171 640 141V233H0Z"
          fill={rock}
          opacity=".32"
        />
        <path d="M348 215L488 197 520 187 551 185 584 170 640 155V228Z" fill={rock} />
        <path fill={water} d="M0 209H640V386H0Z" />
        {Array.from({ length: 41 }, (_, i) => {
          const y = 212 + i * 4.4
          const x = 440 - index * 23 + Math.sin(i * 54) * i * 1.7
          const w = 12 + Math.cos(i * 13) * 11 + i * 0.8
          return <path key={i} d={`M${x - w} ${y}l${w * 2} -1 -${w * 0.65} 2Z`} fill={sky} opacity=".83" />
        })}
        <path
          d="M0 135L66 159 99 155 140 173 181 173 235 198 263 196 292 211 328 215 344 235 386 242 202 250 0 275Z"
          fill={rock}
        />
        {tower && (
          <g>
            <path d="M147 178L154 96H173L182 182Z" fill="#fff4d5" />
            <path d="M166 99L174 96 181 182 172 177Z" fill="#dc9665" />
            <path d="M151 128H176L177 144H149Z" fill="#bf472e" />
            <path
              d="M153 98V79L163 68 174 79V98ZM148 98H179V103H148ZM162 167H167V181H162ZM161 109H165V118H161Z"
              fill={ink}
            />
            <path d="M156 82H171V92H156Z" fill="#ffe59e" />
            <path d="M182 157H220V186H182Z" fill="#ffe9c3" />
            <path d="M178 157L192 144H211L226 158Z" fill={ink} />
          </g>
        )}
        {Array.from({ length: 5 }, (_, i) => (
          <path
            key={i}
            fill={ink}
            d="M0 0Q15 -4 23 3Q35 -6 49 -5Q32 0 24 9Q14 2 0 0"
            transform={`translate(${242 + i * 23} ${68 + Math.sin(i * 1.45) * 23}) scale(${0.65 - i * 0.074}) rotate(-8)`}
          />
        ))}
        <path
          d="M0 141L48 168 110 162 145 185 194 182 212 198 245 206 272 240 322 260 332 273 366 278 300 282 242 272 218 283 143 288 0 324Z"
          fill={ink}
        />
        <path
          d="M0 295L67 277 139 292 186 319 218 325 294 349 318 386H0ZM640 275L594 293 579 318 503 336 468 359 405 366 378 386H640Z"
          fill={ink}
        />
        <path
          d="M189 224L250 252 265 267 234 260ZM14 196L80 221 135 255 83 235ZM640 301L577 347 532 359 592 328Z"
          fill={rock}
        />
        <path
          d="M278 300L490 296 367 302ZM445 256L614 253 579 256ZM23 269L216 267 139 270ZM327 329L418 326 404 329Z"
          fill={sky}
          opacity=".8"
        />
      </g>
    </svg>
  )
}
