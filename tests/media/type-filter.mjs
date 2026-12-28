const trigger = (root) => root.getByRole('combobox', { name: 'Media type' })

export async function chooseType(root, type) {
  await trigger(root).click()
  await root.getByRole('option', { name: type, exact: true }).click()
  await root.getByRole('listbox').waitFor({ state: 'hidden' })
}

export async function availableTypes(root) {
  if (!(await trigger(root).count())) return []
  await trigger(root).click()
  const options = root.getByRole('listbox').getByRole('option')
  await options.first().waitFor()
  const labels = await options.allTextContents()
  await options.first().press('Escape')
  await root.getByRole('listbox').waitFor({ state: 'hidden' })
  return labels
}
