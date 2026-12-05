#!/usr/bin/env sh
# Portal entry: build the app (non-fatal), then run the backend on the shared venv.
set -u
ROOT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
# The stack (web_service/) holds lilak_ui/, neon_ui/ and service_manager/. This service
# sits in lilak_analysis/ (racklist/ for portal.js is in lilak_rack/) — or, in the image, flat in the stack.
STACK=$(cd -P "$ROOT_DIR/.." && pwd)
[ -d "$STACK/service_manager" ] || STACK=$(cd -P "$STACK/.." && pwd)
PORT="${1:-8050}"
# A sandbox portal (its data root is not this stack's data/) builds into its own
# folder and leaves dist/ alone: dist/ is what the live portal serves.
DIST="$ROOT_DIR/dist"
_stack="${STACK:-$(cd -P "$ROOT_DIR/.." && pwd)}"
if [ -n "${PORTAL_DATA_ROOT:-}" ] && [ "$(cd -P "$PORTAL_DATA_ROOT" 2>/dev/null && pwd)" != "$(cd -P "$_stack/data" 2>/dev/null && pwd)" ]; then
  DIST="$PORTAL_DATA_ROOT/_dist/$(basename "$ROOT_DIR")"
fi
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
export PATH
# Build only when the app's sources — or the kit's — are newer than the last build.
KIT="${LILAK_UI_PATH:-$STACK/lilak_ui}"
stale() {
  [ ! -f "$DIST/index.html" ] && return 0
  [ -n "$(find "$ROOT_DIR/src-lilak" "$ROOT_DIR/index.html" "$ROOT_DIR/vite.config.js" "$ROOT_DIR/package.json" \
    "$KIT/src" "$STACK/neon_ui/src" "$STACK/lilak_rack/racklist" -newer "$DIST/index.html" -print 2>/dev/null | head -n 1)" ]
}
if command -v npm >/dev/null 2>&1 && stale; then
  LILAK_UI_PATH="${LILAK_UI_PATH:-$STACK/lilak_ui}" npm --prefix "$ROOT_DIR" run build -- --outDir "$DIST" --emptyOutDir \
    || echo "[portal-serve] build failed; serving existing dist/" >&2
fi
[ -f "$DIST/index.html" ] || DIST="$ROOT_DIR/dist"   # no build of its own yet: serve the live one
cd "$ROOT_DIR/backend"
ROOT_VIEW_DATA_DIR="${PORTAL_PROJECT_DATA:-$ROOT_DIR/data}" ROOT_VIEW_DIST_DIR="$DIST" \
  exec "${PORTAL_PYTHON:-$STACK/service_manager/.venv/bin/python}" -m uvicorn main:app --host 127.0.0.1 --port "$PORT"
