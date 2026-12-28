#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CRATES="$ROOT/crates"
SWIFT="$ROOT/platform/macos/PendrakeSync"
GEN="$SWIFT/Generated"
FFI_SWIFT="$SWIFT/Sources/PendrakeFFI"
FFI_C="$SWIFT/Sources/pendrake_ffiFFI"
APP="$SWIFT/build/PendrakeSync.app"
ICON="$ROOT/src-tauri/icons/icon.icns"

PROFILE="${PENDRAKE_HELPER_PROFILE:-release}"
TARGET="${PENDRAKE_HELPER_TARGET:-}"
HOST_TRIPLE="$(rustc -vV | sed -n 's/host: //p')"

CARGO_PROFILE_ARGS=()
if [ "$PROFILE" = "release" ]; then
    CARGO_PROFILE_ARGS=(--release)
fi

EXTRA_CARGO_ARGS=()
if [ -n "${PENDRAKE_HELPER_CARGO_ARGS:-}" ]; then
    read -r -a EXTRA_CARGO_ARGS <<< "$PENDRAKE_HELPER_CARGO_ARGS"
fi

CARGO_TARGET_ARGS=()
SWIFT_ARCH_ARGS=()
if [ -n "$TARGET" ]; then
    CARGO_TARGET_ARGS=(--target "$TARGET")
    TARGET_DIR="$CRATES/target/$TARGET/$PROFILE"
    case "$TARGET" in
        aarch64-apple-darwin) SWIFT_ARCH_ARGS=(--arch arm64) ;;
        x86_64-apple-darwin) SWIFT_ARCH_ARGS=(--arch x86_64) ;;
        *)
            echo "unsupported macOS target triple: $TARGET" >&2
            exit 1
            ;;
    esac
else
    TARGET_DIR="$CRATES/target/$PROFILE"
fi

DYLIB="$TARGET_DIR/libpendrake_ffi.dylib"

(
    cd "$CRATES"
    cargo build \
        ${CARGO_PROFILE_ARGS[@]+"${CARGO_PROFILE_ARGS[@]}"} \
        -p pendrake-ffi \
        ${CARGO_TARGET_ARGS[@]+"${CARGO_TARGET_ARGS[@]}"} \
        ${EXTRA_CARGO_ARGS[@]+"${EXTRA_CARGO_ARGS[@]}"}
)

if [ -z "$TARGET" ] || [ "$TARGET" = "$HOST_TRIPLE" ]; then
    (
        cd "$CRATES"
        cargo run --quiet \
            ${CARGO_PROFILE_ARGS[@]+"${CARGO_PROFILE_ARGS[@]}"} \
            -p pendrake-ffi \
            ${CARGO_TARGET_ARGS[@]+"${CARGO_TARGET_ARGS[@]}"} \
            ${EXTRA_CARGO_ARGS[@]+"${EXTRA_CARGO_ARGS[@]}"} \
            --bin uniffi-bindgen -- \
            generate --library "$DYLIB" --language swift --out-dir "$GEN"
    )
else
    (
        cd "$CRATES"
        cargo run --quiet \
            -p pendrake-ffi \
            ${EXTRA_CARGO_ARGS[@]+"${EXTRA_CARGO_ARGS[@]}"} \
            --bin uniffi-bindgen -- \
            generate --library "$DYLIB" --language swift --out-dir "$GEN"
    )
fi

install_if_changed() {
    cmp -s "$1" "$2" 2>/dev/null || cp "$1" "$2"
}
mkdir -p "$FFI_SWIFT" "$FFI_C"
install_if_changed "$GEN/pendrake_ffi.swift" "$FFI_SWIFT/pendrake_ffi.swift"
install_if_changed "$GEN/pendrake_ffiFFI.h" "$FFI_C/pendrake_ffiFFI.h"
install_if_changed "$GEN/pendrake_ffiFFI.modulemap" "$FFI_C/module.modulemap"

export PENDRAKE_HELPER_PROFILE="$PROFILE"
export PENDRAKE_HELPER_RUST_TARGET="$TARGET"
(
    cd "$SWIFT"
    swift build -c "$PROFILE" ${SWIFT_ARCH_ARGS[@]+"${SWIFT_ARCH_ARGS[@]}"} --product PendrakeSync
)
BIN="$(cd "$SWIFT" && swift build -c "$PROFILE" ${SWIFT_ARCH_ARGS[@]+"${SWIFT_ARCH_ARGS[@]}"} --show-bin-path)/PendrakeSync"

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Frameworks" "$APP/Contents/Resources"
cp "$BIN" "$APP/Contents/MacOS/PendrakeSync"
cp "$DYLIB" "$APP/Contents/Frameworks/libpendrake_ffi.dylib"
cp "$SWIFT/Info.plist" "$APP/Contents/Info.plist"
cp "$ICON" "$APP/Contents/Resources/icon.icns"

chmod u+w "$APP/Contents/MacOS/PendrakeSync" "$APP/Contents/Frameworks/libpendrake_ffi.dylib"
install_name_tool -id "@rpath/libpendrake_ffi.dylib" "$APP/Contents/Frameworks/libpendrake_ffi.dylib"
OLD_DYLIB="$(otool -L "$APP/Contents/MacOS/PendrakeSync" | awk '/libpendrake_ffi\.dylib/ {print $1; exit}')"
if [ -n "$OLD_DYLIB" ] && [ "$OLD_DYLIB" != "@rpath/libpendrake_ffi.dylib" ]; then
    install_name_tool -change "$OLD_DYLIB" "@rpath/libpendrake_ffi.dylib" "$APP/Contents/MacOS/PendrakeSync"
fi

if otool -L "$APP/Contents/MacOS/PendrakeSync" | grep -q "$CRATES"; then
    echo "PendrakeSync still links against build-directory dylib" >&2
    otool -L "$APP/Contents/MacOS/PendrakeSync" >&2
    exit 1
fi

xattr -crs "$APP"

TEMP_DIR=""
TEMP_KEYCHAIN=""
ORIG_KEYCHAINS=()
cleanup_keychain() {
    if [ -n "$TEMP_KEYCHAIN" ]; then
        if [ "${#ORIG_KEYCHAINS[@]}" -gt 0 ]; then
            security list-keychains -d user -s "${ORIG_KEYCHAINS[@]}" >/dev/null 2>&1 || true
        fi
        security delete-keychain "$TEMP_KEYCHAIN" >/dev/null 2>&1 || true
    fi
    if [ -n "$TEMP_DIR" ]; then
        rm -rf "$TEMP_DIR"
    fi
}
trap cleanup_keychain EXIT

if [ -n "${APPLE_SIGNING_IDENTITY:-}" ]; then
    KEYCHAIN_ARGS=()
    if [ -n "${APPLE_CERTIFICATE:-}" ] && [ -n "${APPLE_CERTIFICATE_PASSWORD:-}" ]; then
        while IFS= read -r kc; do
            kc="${kc#"${kc%%[![:space:]]*}"}"
            kc="${kc%\"}"
            kc="${kc#\"}"
            [ -n "$kc" ] && ORIG_KEYCHAINS+=("$kc")
        done < <(security list-keychains -d user)

        TEMP_DIR="$(mktemp -d /tmp/pendrake-helper-sign.XXXXXX)"
        TEMP_KEYCHAIN="$TEMP_DIR/signing.keychain-db"
        TEMP_P12="$TEMP_DIR/cert.p12"
        KEYCHAIN_PASS="$(uuidgen)"

        printf '%s' "$APPLE_CERTIFICATE" | base64 --decode > "$TEMP_P12"
        security create-keychain -p "$KEYCHAIN_PASS" "$TEMP_KEYCHAIN"
        security set-keychain-settings -lut 21600 "$TEMP_KEYCHAIN"
        security unlock-keychain -p "$KEYCHAIN_PASS" "$TEMP_KEYCHAIN"
        security import "$TEMP_P12" -P "$APPLE_CERTIFICATE_PASSWORD" -A -t cert -f pkcs12 -k "$TEMP_KEYCHAIN"
        security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$KEYCHAIN_PASS" "$TEMP_KEYCHAIN"
        security list-keychains -d user -s "$TEMP_KEYCHAIN" ${ORIG_KEYCHAINS[@]+"${ORIG_KEYCHAINS[@]}"}
        KEYCHAIN_ARGS=(--keychain "$TEMP_KEYCHAIN")
    fi

    codesign --force --options runtime --timestamp \
        ${KEYCHAIN_ARGS[@]+"${KEYCHAIN_ARGS[@]}"} \
        --sign "$APPLE_SIGNING_IDENTITY" \
        "$APP/Contents/Frameworks/libpendrake_ffi.dylib"
    codesign --force --options runtime --timestamp \
        ${KEYCHAIN_ARGS[@]+"${KEYCHAIN_ARGS[@]}"} \
        --sign "$APPLE_SIGNING_IDENTITY" \
        "$APP"
else
    codesign --force --sign - "$APP/Contents/Frameworks/libpendrake_ffi.dylib"
    codesign --force --sign - "$APP"
fi

codesign --verify --deep --strict "$APP"
echo "built $APP"
