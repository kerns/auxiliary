// Paper-cut illustrations for Soundings. Palette, light and silhouette change by location.
const plates = {
  'North Head': ['#f8d599', '#ef592d', '#639797', '#2c5e65', '#102f39', 708, 214],
  'Night crossing': ['#344f6d', '#ffdd8c', '#618899', '#183f55', '#112738', 735, 158],
  'Low water': ['#f3d9bd', '#e97852', '#bbabab', '#885e50', '#51342e', 453, 276],
  'Green cape': ['#e9dca0', '#e79942', '#7fb3a4', '#36685c', '#133e3c', 296, 170],
  'Cold morning': ['#c5d9de', '#fff8dc', '#92b4bd', '#436b82', '#1e384b', 547, 179],
  'Red island': ['#ee9978', '#ffd374', '#c06e58', '#823f49', '#392838', 725, 268],
}

function Lighthouse() {
  return (
    <g>
      <path d="M227 346 244 140H289L307 346Z" fill="#fff3d4" />
      <path d="M273 140H289L307 346H278Z" fill="#dca071" />
      <path d="M239 193H294L298 237H235Z" fill="#c84228" />
      <path d="M229 142V130H305V142ZM238 108 265 85V68H269V85L297 108Z" />
      <path d="M247 110H287V130H247Z" fill="#ffb747" stroke="currentColor" strokeWidth="5" />
      <path
        d="M266 109V131M230 116V134M304 116V134M230 118H244M289 118H304"
        stroke="currentColor"
        strokeWidth="3"
      />
      <path d="M257 162H265V177H257ZM256 260H265V277H256ZM254 310Q263 298 272 310V344H254Z" />
      <path d="M306 289 335 263 370 292V338H307Z" fill="#fff1d2" />
      <path d="M333 263H398L429 294H363Z" fill="#ba3f23" />
      <path d="M363 294H420V339H363Z" fill="#da9c6e" />
      <path d="M322 301H332V317H322ZM378 303H390V318H378ZM399 303H411V318H399ZM386 269V247H399V270Z" />
    </g>
  )
}

function Sailboat({ x, y, size }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M-65 -20Q-15 -13 65 -24L44 0H-46Z" />
      <path d="M-5 -161V-17" stroke="currentColor" strokeWidth="3" />
      <path d="M0 -155 63 -36 0 -29Z" fill="#fff3d3" />
      <path d="M-11 -129 -12 -30 -54 -36Z" fill="#e9683e" />
      <path d="M-60 9 44 6 -23 14Z" opacity=".7" />
    </g>
  )
}

function Pines({ x, y }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {[84, 120, 95, 165, 126, 97, 104, 64, 78, 44].map((h, i) => (
        <path
          key={i}
          transform={`translate(${i * 26} 0) scale(${h / 100})`}
          d="M0 -100 -10 -64 -5 -66 -17 -41 -10 -45 -23 -12 -4 -16 -3 0H3L5 -18 21 -12 10 -46 17 -42 6 -70 10 -66Z"
        />
      ))}
    </g>
  )
}

function NightSky({ x, y, light }) {
  return (
    <>
      <defs>
        <linearGradient id="night-sky" x2="0" y2="1">
          <stop stopColor="#0d2137" />
          <stop offset=".62" stopColor="#395a76" />
          <stop offset="1" stopColor="#839aab" />
        </linearGradient>
      </defs>
      <rect width="1000" height="392" fill="url(#night-sky)" />
      <g fill={light} opacity=".78">
        {[[81, 137], [182, 38], [241, 97], [266, 84], [368, 165], [407, 58],
          [617, 72], [711, 146], [789, 85], [869, 116], [921, 62]].map(([cx, cy], i) => (
          <circle key={cx} cx={cx} cy={cy} r={i % 3 === 0 ? 2 : 1.2} />
        ))}
      </g>
      <circle cx={x} cy={y} r={78} fill={light} />
      <path fill="#7494a7" opacity=".48" d="M296 215L450 208 493 209 563 201 681 197 532 214Z" />
    </>
  )
}

function MoonReflection() {
  return (
    <g>
      <path fill="#789fac" d="M512 396H591L552 400ZM543 407L601 404 578 410ZM561 424L609 420 587 425ZM509 450L628 444 571 451ZM535 469L607 464 565 470ZM449 478L553 474 534 480ZM485 499L655 492 572 499ZM399 522L525 517 464 523ZM530 531L676 526 575 533ZM440 555L568 550 530 557ZM523 587L622 584 572 590ZM396 627L629 622 502 629Z" />
      <path fill="#e1e9de" d="M557 416L587 414 571 418ZM576 434L611 431 590 435ZM513 454L597 452 560 457ZM484 462L564 459 532 464ZM534 479L611 476 573 481ZM464 490L572 486 514 492ZM500 509L611 507 569 512ZM517 521L573 517 557 522ZM465 542L586 537 545 543ZM526 566L625 562 585 568ZM451 577L538 575 518 579ZM481 608L619 602 540 608Z" />
    </g>
  )
}

export default function Print({ name, dark = false }) {
  if (!Object.hasOwn(plates, name)) return <div className="missing">Illustration unavailable</div>
  const night = dark && name === 'Cold morning'
  const [sky, sun, water, rock, ink, x, y] = night
    ? ['#476f85', '#f6f1d9', '#285168', '#1b354c', '#091c2c', ...plates[name].slice(5)]
    : plates[name]
  const head = name === 'North Head'
  const dusk = name === 'Night crossing'
  const house = name === 'Red island'
  const green = name === 'Green cape'
  const cold = name === 'Cold morning'
  const birds = night
    ? ['translate(653 268) rotate(-8) scale(.72)', 'translate(694 248) rotate(9) scale(.55)', 'translate(733 254) scale(.4)']
    : Array.from({ length: 6 }, (_, i) =>
        `translate(${(green ? 580 : 414) + i * 33} ${126 + Math.sin(i * 1.4) * 24 + i * 4}) rotate(${i * 9 - 23}) scale(${1 - i * 0.1})`,
      )
  return (
    <svg
      className="print"
      viewBox="0 0 1000 660"
      role="img"
      aria-label={name}
      color={ink}
      fill={ink}
      preserveAspectRatio="xMidYMid slice"
    >
      <rect width="1000" height="660" fill={sky} />
      {night ? <NightSky x={x} y={y} light={sun} /> : <circle cx={x} cy={y} r={dusk ? 75 : 102} fill={sun} />}
      <g fill="#fff5df" opacity={dusk || night ? 0.12 : 0.52}>
        <path d="M0 64 102 73 135 81 232 89 0 87ZM583 48 630 41 757 38 919 17 1000 15V37L746 50Z" />
        <path d="M497 212 700 206 838 176 926 177 1000 161V193L838 192 731 213Z" />
      </g>
      <g fill={rock}>
        <path
          opacity=".36"
          d="M0 235 95 255 168 252 241 274 304 287 400 283 501 312 537 311 603 335 730 331 820 295 878 301 1000 252V405H0Z"
        />
        <path
          opacity=".7"
          d="M0 255 180 309 291 312 362 348 475 360 538 382 637 366 710 373 795 341 857 339 948 309 1000 315V399H0Z"
        />
        <path d="M740 397 830 367 861 365 914 349 959 352 1000 333V411Z" />
      </g>
      <path fill={water} d="M0 392H1000V660H0Z" />
      {night ? <MoonReflection /> : Array.from({ length: 43 }, (_, i) => {
        const row = 395 + 5.9 * i
        const start = x + Math.sin(i * 21) * i * 2
        const w = 17 + Math.cos(i * 11) * 14 + i * 1.6
        return (
          <path key={i} d={`M${start - w} ${row}l${w * 2} -2 -${w * 0.65} 4Z`} fill={sky} opacity=".86" />
        )
      })}
      {birds.map(transform => (
        <path
          key={transform}
          transform={transform}
          d="M0 0Q17 -4 24 6Q32 -5 48 -4Q32 0 24 12Q18 4 0 0"
        />
      ))}
      {head && <Lighthouse />}
      {house && (
        <g>
          <path d="M195 348V269L248 218 310 267V350Z" fill="#a9402a" />
          <path d="M310 267H425V350H310Z" fill="#812f29" />
          <path d="M184 271 248 209H375L438 270H304L248 223 198 271ZM332 216V176H353V219Z" />
          <path fill="#ffe1a0" d="M220 280H240V308H220ZM337 285H358V314H337ZM381 285H402V314H381Z" />
          <path d="M258 283H285V344H258Z" />
        </g>
      )}
      {(green || cold || house) && <Pines x={green ? 681 : -39} y={345} />}
      <g transform={green ? 'translate(1000 0) scale(-1 1)' : undefined}>
        <path
          fill={rock}
          d="M0 301 140 319 238 331 362 323 415 329 467 359 471 383 554 411 587 438 322 433 110 469 0 443Z"
        />
        <path d="M0 294 147 314 178 341 228 345 265 363 350 367 432 405 546 419 569 440 302 449 208 475 92 469 0 515Z" />
        <path fill={rock} d="M187 401 263 405 300 422 264 417ZM11 343 79 358 114 391 54 368Z" />
      </g>
      {dusk && <Sailboat x={686} y={520} size={1.42} />}
      {(head || green || cold) && <Sailboat x={green ? 243 : 832} y={465} size={0.55} />}
      <path
        fill={rock}
        d="M0 552 147 538 221 567 302 584 391 660H0ZM1000 479 898 491 826 540 772 560 739 603 608 660H1000Z"
      />
      <path d="M0 516 107 555 219 596 282 606 342 660H0ZM1000 497 943 523 864 542 780 613 692 660H1000Z" />
      <path
        fill={sky}
        opacity=".8"
        d="M132 496 374 490 277 498ZM405 548 618 544 542 550ZM727 478 899 477 861 481ZM293 603 478 595 357 605Z"
      />
    </svg>
  )
}
