// Optional alternatives to the local photo build. Each receives a public
// catalog asset, alt text and a frame from pictureFrame. Neither stores files.
function properties({ src, width, height }, alt, { style, sizes }) {
  if (!/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(?:webp|png|jpe?g|svg)$/i.test(src))
    throw Error('Use a public picture from the local catalog')
  return { src, width, height, alt, style, sizes }
}

// Use only on a zone configured for Cloudflare Image Transformations.
export function cloudflareImage(asset, alt, frame) {
  const props = properties(asset, alt, frame)
  if (/\.svg$/i.test(props.src)) return props
  const widths = [640, 1280, 1920].filter((w) => w < props.width)
  const srcSet = [...widths, props.width]
    .map((w) => '/cdn-cgi/image/width=' + w + ',format=auto' + props.src + ' ' + w + 'w')
    .join(', ')
  return { ...props, srcSet }
}

// Supply getImageProps from next/image in a Next.js site with the image optimizer.
export function nextImage(getImageProps, asset, alt, frame) {
  const props = properties(asset, alt, frame)
  return getImageProps({ ...props, unoptimized: /\.svg$/i.test(props.src) }).props
}
