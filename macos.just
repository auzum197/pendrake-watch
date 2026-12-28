set shell := ["bash", "-cu"]

# Build the macOS notification helper. `just macos helper debug` for a quick Swift-only build.
helper profile="release":
    PENDRAKE_HELPER_PROFILE={{profile}} scripts/build-macos-helper.sh

# Build the macOS notification helper for a specific target triple.
helper-target triple *cargo_args:
    PENDRAKE_HELPER_TARGET={{triple}} PENDRAKE_HELPER_CARGO_ARGS="{{cargo_args}}" scripts/build-macos-helper.sh

# `bundle` lives in the root justfile, out of this module's scope, so it runs as
# a `just` call in the body rather than as a dependency.

# Build helper and bundle, then open the production app so a notification click opens the tx screen.
run: stop
    -rm -rf src-tauri/target/debug/bundle
    just bundle
    open "src-tauri/target/release/bundle/macos/Pendrake Watch.app"

# Stop any background daemons.
stop:
    -pkill -x pendraked
    -pkill -f PendrakeSync.app
