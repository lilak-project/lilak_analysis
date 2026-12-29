# lilak_analysis

The LILAK software services of the [LILAK Web Portal](https://github.com/lilak-project).

| folder | what |
|---|---|
| `lilak_flow/` | **lilak flow** — the LILAK parameter files under `$LILAK_PATH` as a list; one with a run in it opens as a flow board |
| `lilak_flow/jobrun/` | the jobrun side: `lilak_run.py` (a recipe's command) and `recipes.py` (writes lilak-init / lilak-run into a recipes.json) |
| `nptool_runner/` | **nptool runner** — an nptool project's run scripts (flat_/batch_…sh, which go through its `run_manager.py`) run from the page: events and seed, follow and stop a run, edit the detector and reaction files, the run ledger with each run's kept inputs, replay, and the output in data viewer |
| `si_mapping/` | **si mapping** — silicon-detector mappings (detector → merging → ZAP → CoBo) as a list; one opens as a wiring flow, with placement, sheet, channel map and tables, and exports the folder LILAK's `LKSiliconMapping` reads (the same files as `lilak si_mapping`) |
| `seed/` | each service's portal manifest |

Drawn with lilak_rack's frame (`racklist`, aliased as `../../lilak_rack/racklist`) and stored by
its `rackstore`, so the portal's stack needs `lilak_rack` beside this checkout. The graph comes
from LILAK's own `macros/lilak_configure_flow_editor.py`, so the host needs LILAK and ROOT.
nptool runner needs the nptool projects (`NPTOOL_PROJECTS`, default `~/Research/nptool_cens/Projects`) and
the scripts that set up Geant4 and nptool (`NPTOOL_ENV`, default `/usr/local/bin/geant4.sh:<nptool_cens>/nptool.sh`).
