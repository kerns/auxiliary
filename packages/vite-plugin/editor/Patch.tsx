import { structuredPatch } from 'diff'

export const limits = { maxEditLength: 300, timeout: 14 }

// Inputs are field values in the editor and synthetic files in Studio.
// Terminate the last line for display only. An absent value has no lines.
export function Patch({ before, after }: { before: string; after: string }) {
  const lines = (text: string) => text && text + '\n'
  const result = before.length + after.length <= 64000 &&
    structuredPatch('', '', lines(before), lines(after), '', '', { ...limits, context: 2 })
  if (!result || !result.hunks.length)
    return (
      <>
        <small>Showing both values in full</small>
        <del>{before}</del>
        <ins>{after}</ins>
      </>
    )
  const { hunks } = result
  return (
    <div className="patch" tabIndex={0} role="region" aria-label="Source changes">
      {hunks.map((hunk) => {
        let old = hunk.oldStart
        let next = hunk.newStart
        return (
          <div key={old}>
            <div className="hunk">@@ -{old},{hunk.oldLines} +{next},{hunk.newLines} @@</div>
            {hunk.lines.map((line, i) => {
              const sign = line[0]
              return (
                <div className="patch-line" key={i} data-sign={sign}>
                  <span>{sign !== '+' && old++}</span>
                  <span>{sign !== '-' && next++}</span>
                  <b>{sign}</b>
                  <code>{line.slice(1)}</code>
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}
