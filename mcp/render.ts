/** The slide renderer, with the green theme's background read from disk. */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { DwellDoc } from '../src/lib/doc'
import { renderSvg as draw, type Theme } from '../src/lib/slideSvg'
import type { Mode } from '../src/types'

export type { Theme }

const wavesFile = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'waves.png')
const waves = existsSync(wavesFile) ? `data:image/png;base64,${readFileSync(wavesFile).toString('base64')}` : undefined

export function renderSvg(doc: DwellDoc, opts: { mode?: Mode; theme?: Theme } = {}): string {
  return draw(doc, { waves, ...opts })
}
