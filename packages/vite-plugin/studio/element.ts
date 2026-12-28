export function element(id: string, owner = document) {
  const node = owner.getElementById(id)
  if (!node) throw Error('Missing Studio element #' + id)
  return node
}
