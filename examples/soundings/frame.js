// The same frame applies to the full image and every width-only delivery service.
export function pictureFrame(asset, crop, focus, slot = 'story') {
  const [l, t, r, b] = crop ? crop.trim().split(/\s+/).map(Number) : [0, 0, 1, 1]
  const [x, y] = focus ? focus.trim().split(/\s+/).map(Number) : [(l + r) / 2, (t + b) / 2]
  const across = 1 / (r - l)
  const down = asset.width / asset.height / (b - t)
  // Account for the part of the image that extends outside the visible frame.
  const size = (vw, max, ratio) => {
    const zoom = Math.max(across, down / ratio)
    return 'min(' + Math.ceil(vw * zoom) + 'vw, ' + Math.ceil(max * zoom) + 'px)'
  }
  const sizes = {
    story: size(90, 940, 1.96),
    card:
      '(max-width: 680px) ' +
      size(90, 612, 1.51) +
      ', (max-width: 850px) ' +
      size(45, 380, 1.51) +
      ', ' +
      size(30, 414, 1.51),
    cover: '(max-width: 680px) ' + size(90, 612, 1.6) + ', ' + size(54, 740, 1.51),
    half: '(max-width: 680px) ' + size(90, 612, 1.51) + ', ' + size(45, 620, 1.51),
    thumb: '(max-width: 680px) ' + size(26, 160, 1) + ', ' + size(22, 280, 1.51),
    wide: size(90, 1240, 1.95),
    pair: size(45, 620, 0.95),
    gallery: size(90, 1240, 1.5),
  }[slot]
  return {
    sizes,
    style: {
      width: `max(${100 * across}cqw, ${100 * down}cqh)`,
      left: (100 * (x - l)) / (r - l) + '%',
      top: (100 * (y - t)) / (b - t) + '%',
      transform: `translate(${-100 * x}%, ${-100 * y}%)`,
    },
  }
}
