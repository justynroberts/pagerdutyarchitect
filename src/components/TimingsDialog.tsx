import { useMemo, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { ArrowCounterClockwise } from '@phosphor-icons/react'
import { useDwell } from '../store'
import { useToast } from '../toast'
import { basisOf, seedItem } from '../lib/seed'
import { fmtExact } from '../lib/time'
import { CATEGORIES, type CatalogItem, type Category } from '../types'
import { DurationInput } from './ui'

const sameTimes = (a: CatalogItem, b: CatalogItem) => a.current === b.current && a.future === b.future

/**
 * Every catalogue step's time now and after, in one table. These are the figures new steps start from, and the
 * MCP server reads the same list, so an AI building a diagram uses them instead of guessing.
 */
export function TimingsDialog({ onClose }: { onClose: () => void }) {
  const catalogue = useDwell((s) => s.catalogue)
  const saveItem = useDwell((s) => s.saveItem)
  const resetItem = useDwell((s) => s.resetItem)
  const resetBuiltIns = useDwell((s) => s.resetBuiltIns)
  const applyCatalogueTimes = useDwell((s) => s.applyCatalogueTimes)
  const toast = useToast((s) => s.show)
  const [q, setQ] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)

  const changed = catalogue.filter((c) => {
    const seed = seedItem(c.id)
    return seed && !sameTimes(seed, c)
  }).length

  const groups = useMemo(() => {
    const term = q.trim().toLowerCase()
    const hit = (c: CatalogItem) => !term || `${c.label} ${c.tool}`.toLowerCase().includes(term)
    return CATEGORIES.map((cat) => ({ cat, items: catalogue.filter((c) => (c.category ?? 'Incident') === cat && hit(c)) })).filter((g) => g.items.length)
  }, [catalogue, q])

  const setTime = (item: CatalogItem, patch: Partial<Pick<CatalogItem, 'current' | 'future'>>) => saveItem({ ...item, ...patch })

  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog dialog--wide timings" aria-describedby="timings-desc">
          <Dialog.Title className="dialog__title">Step timings</Dialog.Title>
          <p id="timings-desc" className="timings__desc">
            Hands-on effort per run for each catalogue step, today and after automation. New steps start from these, and the MCP server
            uses them when an AI builds a diagram. Only what a person does, or what PagerDuty changes, needs a time: signals, decisions, waits
            and pipeline machine time stay at 0s. Type 1s, 20s, 1m 30s, 15 (minutes) or 1.5h.
          </p>
          <input className="input timings__search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a step or tool" aria-label="Find a step or tool" />
          <div className="timings__scroll">
            <table className="timings__table">
              <thead>
                <tr>
                  <th scope="col">Step</th>
                  <th scope="col" className="timings__num">Now</th>
                  <th scope="col" className="timings__num">After</th>
                  <th scope="col">Assumes</th>
                  <th scope="col">
                    <span className="sr-only">Reset</span>
                  </th>
                </tr>
              </thead>
              {groups.map(({ cat, items }) => (
                <tbody key={cat}>
                  <tr className="timings__group">
                    <th scope="rowgroup" colSpan={5}>
                      {cat as Category}
                    </th>
                  </tr>
                  {items.map((c) => {
                    const seed = seedItem(c.id)
                    const edited = !!seed && !sameTimes(seed, c)
                    return (
                      <tr key={c.id} data-edited={edited || undefined}>
                        <th scope="row">
                          <span className="timings__label">{c.label}</span>
                          {c.tool && <span className="timings__tool">{c.tool}</span>}
                        </th>
                        <td className="timings__num">
                          <DurationInput className="input--sm" value={c.current} ariaLabel={`${c.label}, takes now`} onValue={(current) => setTime(c, { current })} />
                        </td>
                        <td className="timings__num">
                          <DurationInput className="input--sm" value={c.future} ariaLabel={`${c.label}, takes after`} onValue={(future) => setTime(c, { future })} />
                        </td>
                        <td className="timings__basis">{basisOf(c) ?? (seed ? '' : 'Your own step.')}</td>
                        <td className="timings__reset">
                          {edited && seed && (
                            <button
                              className="btn btn--icon"
                              aria-label={`Put ${c.label} back to ${fmtExact(seed.current)} now, ${fmtExact(seed.future)} after`}
                              title={`Default: ${fmtExact(seed.current)} now, ${fmtExact(seed.future)} after`}
                              onClick={() => resetItem(c.id)}
                            >
                              <ArrowCounterClockwise size={14} />
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              ))}
            </table>
            {groups.length === 0 && <p className="timings__empty">No step matches “{q}”.</p>}
          </div>
          <div className="timings__foot">
            {confirmReset ? (
              <>
                <span>Put all {changed} changed built-in steps back to their defaults?</span>
                <button
                  className="btn btn--danger"
                  onClick={() => {
                    resetBuiltIns()
                    setConfirmReset(false)
                  }}
                >
                  Reset
                </button>
                <button className="btn" onClick={() => setConfirmReset(false)}>
                  Keep them
                </button>
              </>
            ) : (
              <button className="btn" disabled={changed === 0} onClick={() => setConfirmReset(true)}>
                Reset all to defaults
              </button>
            )}
            <span className="timings__spacer" />
            <button
              className="btn"
              title="Steps on this diagram with the same kind and name as a catalogue step take its times"
              onClick={() => {
                const n = applyCatalogueTimes()
                toast(n ? `Updated ${n} step${n === 1 ? '' : 's'} on this diagram. Undo puts them back.` : 'Every matching step on this diagram already has these times')
              }}
            >
              Apply to this diagram
            </button>
            <Dialog.Close asChild>
              <button className="btn btn--primary">Done</button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
