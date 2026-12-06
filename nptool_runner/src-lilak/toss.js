/**
 * "> LILAK": a flat run goes to lilak flow, which asks (as its +new does) what the parameter file starts from
 * and how it finds this run's output, then makes and opens it (lilak flow's toss.jsx, `#open=toss:<run>`).
 * nptool runner only asks; it never writes into lilak flow.
 */
import { linkProject, openInService } from 'racklist'

export function sendToLilak(r) {
  const run = { project: r.project, run: r.run, label: r.label, output_path: r.output_path }
  openInService('lilak_flow', linkProject('lilak_flow') || 'flows', `toss:${JSON.stringify(run)}`)
}
