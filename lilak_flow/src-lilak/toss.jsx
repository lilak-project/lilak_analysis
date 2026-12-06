/**
 * A run from nptool runner ("> LILAK"): nptool runner only asks (`#open=toss:<run as JSON>`); here +new's dialog
 * (NewFile.jsx) opens filled for it — the nptool_runner root under the run's project folder, the favourite last
 * picked for that detector, the run's output as InputFileName — and the file made is opened.
 */
import { openInService, PORTAL_PROJECT } from 'racklist'
import { askNewFile } from './NewFile.jsx'

/** The ask in the address, taken before the rack reads it (it would look for a file by that name). */
export function takeToss() {
  // The portal writes the ask encoded (`#open=toss%3A%7B…`), a page of its own may not: read it decoded.
  const m = /#open=([^&]+)/.exec(window.location.hash || '')
  let ask = ''
  try { ask = decodeURIComponent(m?.[1] || '') } catch { return null }
  if (!ask.startsWith('toss:')) return null
  try { window.history.replaceState(null, '', window.location.pathname + window.location.search) } catch { /* fine */ }
  try {
    const r = JSON.parse(ask.slice(5))
    return r && r.output_path && r.project ? r : null
  } catch { return null }
}

/** The dialog for a run asked by nptool runner: +new's, filled for the run; the file made is opened
 *  (the portal opens this list at it). */
export const BOARD_NEXT = 'lilak_flow.board_next'   // the file whose board opens when its editor comes up (def.jsx Bar)
export async function askToss(r) {
  const made = await askNewFile({ withTemplate: true, toss: r })
  if (!made?.id) return
  sessionStorage.setItem(BOARD_NEXT, made.id)
  openInService('lilak_flow', PORTAL_PROJECT, made.id)
}
