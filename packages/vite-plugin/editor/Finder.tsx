import { Combobox } from '@base-ui/react/combobox'
import { Search, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './Button'
import { pageDetail, pageName } from '../src/page-name'
import { Dialog } from './Dialog'
import { Input } from './Input'
import type { AdminRow } from '../src/protocol'

export default function Finder({
  rows,
  changes,
  status,
  section,
  label,
  close,
  choose,
}: {
  rows: AdminRow[]
  changes: Map<string, string>
  status: ReactNode
  section: (row: AdminRow) => string
  label: (row: AdminRow) => ReactNode
  close: () => void
  choose: (row: AdminRow) => void
}) {
  return (
    <Dialog
      title="Find content"
      className="finder"
      width={560}
      cancel={close}
      dismissOutside
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault()
          close()
        }
      }}
    >
      <Combobox.Root<AdminRow>
        inline
        open
        autoHighlight
        items={rows}
        itemToStringLabel={(row) => pageName(row.route, row.title)}
        itemToStringValue={(row) => row.route}
        filter={(row, query) =>
          [
            section(row),
            pageName(row.route, row.title),
            row.path,
            row.route === '/' ? row.title : '',
            row.draft ? 'Draft' : '',
            changes.has(row.route) ? 'Unsaved changes' : '',
          ]
            .join(' ')
            .toLowerCase()
            .includes(query.trim().toLowerCase())
        }
        onValueChange={(row) => {
          if (row && !changes.get(row.route)) choose(row)
        }}
      >
        <div className="finder-search">
          <Search size={18} aria-hidden="true" />
          <Combobox.Input
            render={<Input />}
            data-dialog-focus
            aria-label="Find content"
            placeholder="Find content"
          />
          <Button size="icon" variant="ghost" aria-label="Close search" onClick={close}>
            <X />
          </Button>
        </div>
        {status || (
          <>
            <Combobox.Empty>No matches</Combobox.Empty>
            <Combobox.List className="finder-results">
              {(row: AdminRow) => (
                <Combobox.Item
                  key={row.id}
                  value={row}
                  disabled={!!changes.get(row.route)}
                  className="finder-item"
                >
                  <span className="finder-name">
                    {label(row)}
                    {row.path && <small>{pageDetail(row)}</small>}
                  </span>
                  <small>{changes.get(row.route) || section(row)}</small>
                </Combobox.Item>
              )}
            </Combobox.List>
          </>
        )}
      </Combobox.Root>
    </Dialog>
  )
}
