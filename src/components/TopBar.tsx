import { useEffect, useMemo, useRef, useState } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import {
  Timer,
  ArrowBendUpLeft,
  ArrowBendUpRight,
  ArrowCircleUp,
  CaretDown,
  FileArrowDown,
  FileArrowUp,
  FileText,
  Plugs,
  FolderOpen,
  Copy,
  Image as ImageIcon,
  ImageSquare,
  BezierCurve,
  ListBullets,
  Graph,
  Presentation,
  Sidebar,
  SidebarSimple,
  TreeStructure,
} from '@phosphor-icons/react'
import { useDwell, type LogoCorner } from '../store'
import { useToast } from '../toast'
import { summarise, summaryMarkdown } from '../lib/time'
import { canvasBlob, copyPng, downloadText, exportScale, renderSlide, savePng, slug, wavesDataUrl } from '../lib/export'
import { renderSvg } from '../lib/slideSvg'
import { TimingsDialog } from './TimingsDialog'
import { parseDoc } from '../lib/doc'
import { useSync } from '../lib/sync'
import { installUpdate, useUpdate, watchUpdates, type UpdateInfo } from '../lib/update'
import { toMermaid } from '../lib/mermaid'
import { computeCommercial } from '../lib/commercial'
import { renderValueSlide, valueMarkdown } from '../lib/valueSlide'
import type { Direction, ThemePref } from '../types'
import { Segmented, Tip } from './ui'

type Props = {
  railOpen: boolean
  inspectorOpen: boolean
  onToggleRail: () => void
  onToggleInspector: () => void
}

export function TopBar({ railOpen, inspectorOpen, onToggleRail, onToggleInspector }: Props) {
  const title = useDwell((s) => s.title)
  const setTitle = useDwell((s) => s.setTitle)
  const checkpoint = useDwell((s) => s.checkpoint)
  const mode = useDwell((s) => s.mode)
  const view = useDwell((s) => s.view)
  const isValue = view === 'commercial'
  const theme = useDwell((s) => s.theme)
  const setTheme = useDwell((s) => s.setTheme)
  const logoCorner = useDwell((s) => s.logoCorner)
  const setLogoCorner = useDwell((s) => s.setLogoCorner)
  const nodes = useDwell((s) => s.nodes)
  const runs = useDwell((s) => s.runsPerMonth)
  const rate = useDwell((s) => s.ratePerHour)
  const overrides = useDwell((s) => s.overrides)
  const canUndo = useDwell((s) => s.past.length > 0)
  const canRedo = useDwell((s) => s.redoStack.length > 0)
  const { undo, redo, tidy, newBlank, loadSample, exportDoc, importDoc } = useDwell.getState()
  const toast = useToast((s) => s.show)
  const fileRef = useRef<HTMLInputElement>(null)
  const file = useDwell((s) => s.file)
  const setFile = useDwell((s) => s.setFile)
  const syncState = useSync((s) => s.state)
  const files = useSync((s) => s.files)
  const refreshFiles = useSync((s) => s.refresh)
  const update = useUpdate((s) => s.info)
  const checkUpdate = useUpdate((s) => s.check)
  useEffect(watchUpdates, [])

  const install = async (info: UpdateInfo) => {
    const where = await installUpdate(info)
    toast(where === 'app' ? `PagerDuty Architect is showing version ${info.latest}. Choose Install Update there.` : `Download version ${info.latest} from the page that opened.`)
  }
  const checkNow = async () => {
    const info = await checkUpdate(true)
    if (!info?.latest) toast('Could not reach the update feed. Check your connection and try again.')
    else if (info.available) void install(info)
    else toast(`You have the latest version, ${info.version}.`)
  }

  const saveToFolder = () => {
    const taken = new Set(files.map((f) => f.name))
    let name = slug(title) || 'diagram'
    if (taken.has(name) && name !== file) {
      let i = 2
      while (taken.has(`${name}-${i}`)) i++
      name = `${name}-${i}`
    }
    setFile(name)
    toast(`Saved as diagrams/${name}.dwell.json. It now updates live from that file.`)
  }
  const sum = useMemo(() => summarise(nodes, runs, rate, overrides), [nodes, runs, rate, overrides])

  const onImport = async (file: File | undefined) => {
    if (!file) return
    const err = importDoc(await file.text())
    toast(err ?? `Opened ${file.name}`)
    if (fileRef.current) fileRef.current.value = ''
  }

  // The slide for what is on screen, the diagram or the Value tab, at scale 2 (4K) or 4 (8K).
  const slideFor = async (scale: number) => {
    const s = useDwell.getState()
    if (s.view === 'commercial') return renderValueSlide(s.commercial, computeCommercial(s.commercial, sum.pct), scale)
    const used = s.flows.filter((f) => s.edges.some((e) => e.data?.flows?.includes(f.id)))
    return renderSlide(nodes, mode, title, s.showTimes ? sum : undefined, used, s.hideRemoved, scale)
  }
  // File name for the slide, ending in `end`: "-4k.png", "-8k.png" or ".svg".
  const slideName = (end: string) => {
    const s = useDwell.getState()
    return (s.view === 'commercial' ? `${slug(s.commercial.customer.trim() || title)}-value-assessment` : `${slug(title)}-${mode}`) + end
  }

  const doPng = async (scale: number) => {
    try {
      const canvas = await slideFor(scale)
      if (!canvas) return toast('Nothing to export yet')
      await savePng(canvas, slideName(scale > 2 ? '-8k.png' : '-4k.png'))
      toast(`PNG saved, ${canvas.width} x ${canvas.height}`)
    } catch {
      toast('The image could not be rendered. Try again after the diagram has settled.')
    }
  }

  // 4K: big enough for any screen, and small enough that Google Slides and PowerPoint keep it as it is.
  const copySlide = async () => {
    try {
      const png = slideFor(2).then((c) => {
        if (!c) throw new Error('empty')
        return canvasBlob(c)
      })
      await copyPng(png)
      toast('Slide copied as a 4K image. Paste it into your deck.')
    } catch (e) {
      toast(e instanceof Error && e.message === 'empty' ? 'Nothing to export yet' : 'Copy was blocked by the browser. Use Export slide PNG instead.')
    }
  }

  const doSvg = async () => {
    try {
      const { doc } = parseDoc(useDwell.getState().exportDoc())
      if (!doc || !nodes.length) return toast('Nothing to export yet')
      const t = document.documentElement.dataset.theme
      const theme = t === 'light' ? 'light' : t === 'night' ? 'dark' : 'green'
      const svg = renderSvg({ ...doc, mode }, { mode, theme, waves: theme === 'green' ? await wavesDataUrl() : undefined })
      downloadText(svg, slideName('.svg'), 'image/svg+xml')
      toast('SVG saved. It stays sharp at any size in PowerPoint and Keynote.')
    } catch {
      toast('The SVG could not be made')
    }
  }

  const copySummary = async () => {
    try {
      const s = useDwell.getState()
      if (s.view === 'commercial') {
        await navigator.clipboard.writeText(valueMarkdown(s.commercial, computeCommercial(s.commercial, sum.pct)))
        return toast('Value Assessment copied as Markdown')
      }
      await navigator.clipboard.writeText(summaryMarkdown(title, nodes, sum))
      toast('Summary table copied as Markdown')
    } catch {
      toast('Copy was blocked by the browser')
    }
  }

  const copyMermaid = async () => {
    try {
      const { nodes, edges, flows, direction } = useDwell.getState()
      await navigator.clipboard.writeText(toMermaid({ nodes, edges, flows, direction, hideRemoved: useDwell.getState().hideRemoved } as never, mode))
      toast('Mermaid copied. Paste it into GitHub, Notion or a wiki.')
    } catch {
      toast('Copy was blocked by the browser')
    }
  }
  const setPresenting = useDwell((s) => s.setPresenting)
  const [timings, setTimings] = useState(false)

  return (
    <header className="topbar">
      <div className="brand">
        <button className="btn btn--icon" aria-label="Show catalogue" title="Show or hide the catalogue ( [ )" aria-pressed={railOpen} onClick={onToggleRail} hidden={view !== 'diagram'}>
          <Sidebar size={18} weight="light" />
        </button>
        <span className="mark" aria-hidden="true">
          <i />
          <i className="hatch" />
        </span>
        <span className="brand__name hide-narrow">PagerDuty Architect</span>
        <input
          className="title-input hide-narrow"
          value={title}
          aria-label="Diagram title"
          onFocus={checkpoint}
          onChange={(e) => setTitle(e.target.value)}
        />
        {file && (
          <span className={`sync hide-narrow ${syncState === 'live' ? 'is-live' : ''}`} title={syncState === 'live' ? `Following diagrams/${file}.dwell.json. Changes from an AI or an editor appear here, and yours are written back.` : 'The diagrams folder is not reachable from here (run npm run dev).'}>
            <i aria-hidden="true" />
            {syncState === 'live' ? `Live: ${file}` : `Not syncing: ${file}`}
          </span>
        )}
      </div>

      <span aria-hidden="true" />

      <div className="topbar__right">
        {update?.available && (
          <button className="btn btn--primary hide-narrow" onClick={() => void install(update)} title={`You have ${update.version}`}>
            <ArrowCircleUp size={16} weight="light" />
            Update to {update.latest}
          </button>
        )}
        <button className="btn hide-narrow" onClick={() => setPresenting(true)} title="Present (P)">
          <Presentation size={16} weight="light" />
          Present
        </button>
        <DropdownMenu.Root modal={false}>
          <DropdownMenu.Trigger asChild>
            <button className="btn hide-narrow">
              File
              <CaretDown size={12} weight="light" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className="menu" align="end" sideOffset={6}>
              <DropdownMenu.Item className="menu__item" onSelect={newBlank}>
                <FileText size={16} weight="light" />
                New blank diagram
              </DropdownMenu.Item>
              <DropdownMenu.Item className="menu__item" onSelect={loadSample}>
                <ListBullets size={16} weight="light" />
                Open the alert engagement sample
              </DropdownMenu.Item>
              <DropdownMenu.Item className="menu__item" onSelect={() => setTimings(true)}>
                <Timer size={16} weight="light" />
                Step timings…
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="menu__sep" />
              <DropdownMenu.Label className="menu__label">Diagrams folder (for AI and MCP)</DropdownMenu.Label>
              <DropdownMenu.Item className="menu__item" onSelect={saveToFolder}>
                <Plugs size={16} weight="light" />
                {file ? 'Save as a new file and follow it' : 'Save here and follow the file'}
              </DropdownMenu.Item>
              <DropdownMenu.Sub onOpenChange={(o) => o && void refreshFiles()}>
                <DropdownMenu.SubTrigger className="menu__item">
                  <FolderOpen size={16} weight="light" />
                  Open from the folder
                  <CaretDown size={12} weight="light" style={{ marginLeft: 'auto', transform: 'rotate(-90deg)' }} />
                </DropdownMenu.SubTrigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.SubContent className="menu" sideOffset={4}>
                    {files.length === 0 && (
                      <DropdownMenu.Item className="menu__item" disabled>
                        No diagrams found
                      </DropdownMenu.Item>
                    )}
                    {files.map((f) => (
                      <DropdownMenu.Item key={f.name} className="menu__item" onSelect={() => setFile(f.name)}>
                        {f.name}
                      </DropdownMenu.Item>
                    ))}
                  </DropdownMenu.SubContent>
                </DropdownMenu.Portal>
              </DropdownMenu.Sub>
              {file && (
                <DropdownMenu.Item className="menu__item" onSelect={() => setFile(null)}>
                  Stop following {file}
                </DropdownMenu.Item>
              )}
              <DropdownMenu.Separator className="menu__sep" />
              <DropdownMenu.Item className="menu__item" onSelect={() => fileRef.current?.click()}>
                <FileArrowUp size={16} weight="light" />
                Import JSON
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className="menu__item"
                onSelect={() => {
                  downloadText(exportDoc(), `${slug(title)}.dwell.json`)
                  toast('Diagram saved as JSON')
                }}
              >
                <FileArrowDown size={16} weight="light" />
                Export JSON
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="menu__sep" />
              <DropdownMenu.Label className="menu__label">Slide</DropdownMenu.Label>
              <DropdownMenu.Item className="menu__item" onSelect={copySlide}>
                <Copy size={16} weight="light" />
                Copy slide image
              </DropdownMenu.Item>
              <DropdownMenu.Item className="menu__item" onSelect={() => doPng(2)}>
                <ImageIcon size={16} weight="light" />
                Export PNG, 4K (Google Slides)
              </DropdownMenu.Item>
              {exportScale() > 2 && (
                <DropdownMenu.Item className="menu__item" onSelect={() => doPng(4)}>
                  <ImageSquare size={16} weight="light" />
                  Export PNG, 8K
                </DropdownMenu.Item>
              )}
              {!isValue && (
                <DropdownMenu.Item className="menu__item" onSelect={doSvg}>
                  <BezierCurve size={16} weight="light" />
                  Export SVG, sharp at any size
                </DropdownMenu.Item>
              )}
              <DropdownMenu.Separator className="menu__sep" />
              <DropdownMenu.Item className="menu__item" onSelect={copySummary}>
                <ListBullets size={16} weight="light" />
                Copy summary table
              </DropdownMenu.Item>
              <DropdownMenu.Item className="menu__item" onSelect={copyMermaid}>
                <Graph size={16} weight="light" />
                Copy as Mermaid
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="menu__sep" />
              <DropdownMenu.Label className="menu__label">PagerDuty logo</DropdownMenu.Label>
              <DropdownMenu.RadioGroup value={logoCorner} onValueChange={(v) => setLogoCorner(v as LogoCorner)}>
                {(
                  [
                    ['bl', 'Bottom left'],
                    ['br', 'Bottom right'],
                    ['off', 'Hidden'],
                  ] as [LogoCorner, string][]
                ).map(([v, label]) => (
                  <DropdownMenu.RadioItem key={v} value={v} className="menu__item">
                    <span className="menu__dot" aria-hidden="true">
                      <DropdownMenu.ItemIndicator>
                        <i />
                      </DropdownMenu.ItemIndicator>
                    </span>
                    {label}
                  </DropdownMenu.RadioItem>
                ))}
              </DropdownMenu.RadioGroup>
              {update && (
                <>
                  <DropdownMenu.Separator className="menu__sep" />
                  <DropdownMenu.Label className="menu__label">Version {update.version}</DropdownMenu.Label>
                  <DropdownMenu.Item className="menu__item" onSelect={() => void checkNow()}>
                    <ArrowCircleUp size={16} weight="light" />
                    {update.available ? `Install version ${update.latest}` : 'Check for updates'}
                  </DropdownMenu.Item>
                </>
              )}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>

        <DropdownMenu.Root modal={false}>
          <DropdownMenu.Trigger asChild>
            <button className="btn hide-narrow">
              <TreeStructure size={16} weight="light" />
              Arrange
              <CaretDown size={12} weight="light" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className="menu" align="end" sideOffset={6}>
              {(
                [
                  ['LR', 'Tidy left to right'],
                  ['TB', 'Tidy top to bottom'],
                ] as [Direction, string][]
              ).map(([dir, label]) => (
                <DropdownMenu.Item key={dir} className="menu__item" onSelect={() => tidy(dir)}>
                  {label}
                  {dir === 'LR' && <kbd>T</kbd>}
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>

        <Tip label="Undo">
          <button className="btn btn--icon" aria-label="Undo" disabled={!canUndo} onClick={undo}>
            <ArrowBendUpLeft size={18} weight="light" />
          </button>
        </Tip>
        <Tip label="Redo">
          <button className="btn btn--icon" aria-label="Redo" disabled={!canRedo} onClick={redo}>
            <ArrowBendUpRight size={18} weight="light" />
          </button>
        </Tip>

        <span className="hide-narrow" style={{ marginLeft: 8 }}>
          <Segmented<ThemePref>
            label="Theme"
            value={theme}
            onChange={setTheme}
            options={[
              { value: 'light', node: 'Light' },
              { value: 'dark', node: 'Green' },
              { value: 'night', node: 'Dark' },
              { value: 'auto', node: 'Auto' },
            ]}
          />
        </span>

        <button className="btn btn--icon" aria-label="Show inspector" aria-pressed={inspectorOpen} onClick={onToggleInspector} hidden={view !== 'diagram'}>
          <SidebarSimple size={18} weight="light" />
        </button>
      </div>
      {timings && <TimingsDialog onClose={() => setTimings(false)} />}
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => onImport(e.target.files?.[0])} />
    </header>
  )
}
