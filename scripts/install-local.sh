#!/usr/bin/env bash
# Build k11s in release mode and install it as `k11s` into ~/.local/bin.
#
# Usage:
#   npm run install:local
#   PREFIX=/usr/local ./scripts/install-local.sh   # different prefix (may need sudo)
#   SKIP_BUILD=1 ./scripts/install-local.sh        # reinstall last build only
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PREFIX="${PREFIX:-$HOME/.local}"
BIN_DIR="$PREFIX/bin"
LIB_DIR="$PREFIX/lib/k11s"
BUILT="$ROOT/src-tauri/target/release/k11s"

cd "$ROOT"

if [[ "${SKIP_BUILD:-0}" != "1" ]]; then
  echo "==> Building k11s (release, no bundle)"
  npx tauri build --no-bundle
fi

[[ -x "$BUILT" ]] || { echo "error: $BUILT not found" >&2; exit 1; }

echo "==> Installing to $LIB_DIR/k11s"
install -Dm755 "$BUILT" "$LIB_DIR/k11s"

# Wrapper: WebKitGTK compositing and the DMA-BUF renderer cause blank windows on
# some GPUs/drivers (NVIDIA, some Wayland setups, VMs). Override by exporting them yourself.
echo "==> Writing launcher $BIN_DIR/k11s"
mkdir -p "$BIN_DIR"
cat > "$BIN_DIR/k11s" <<EOF
#!/bin/sh
export WEBKIT_DISABLE_COMPOSITING_MODE="\${WEBKIT_DISABLE_COMPOSITING_MODE:-1}"
export WEBKIT_DISABLE_DMABUF_RENDERER="\${WEBKIT_DISABLE_DMABUF_RENDERER:-1}"
exec "$LIB_DIR/k11s" "\$@"
EOF
chmod 755 "$BIN_DIR/k11s"

# Desktop entry + icon (user-level; overrides any system k11s.desktop)
DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}"
[[ "$PREFIX" == "$HOME/.local" ]] || DATA_DIR="$PREFIX/share"
ICON_DIR="$DATA_DIR/icons/hicolor/128x128/apps"
APP_DIR="$DATA_DIR/applications"

echo "==> Installing icon $ICON_DIR/k11s.png"
install -Dm644 "$ROOT/src-tauri/icons/128x128.png" "$ICON_DIR/k11s.png"

echo "==> Writing desktop entry $APP_DIR/k11s.desktop"
mkdir -p "$APP_DIR"
cat > "$APP_DIR/k11s.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=k11s
Comment=Kubernetes viewer
Exec=$BIN_DIR/k11s
Icon=k11s
Terminal=false
Categories=Development;
StartupWMClass=k11s
EOF

command -v update-desktop-database >/dev/null && update-desktop-database -q "$APP_DIR" || true
command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -q -t "$DATA_DIR/icons/hicolor" 2>/dev/null || true

echo "==> Done: $(command -v k11s 2>/dev/null || echo "$BIN_DIR/k11s")"
