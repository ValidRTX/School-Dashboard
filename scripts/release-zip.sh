#!/usr/bin/env bash
# Baut die Windows-ZIP: oben die Doppelklick-Dateien, darunter programm\ mit dem Quellcode.
# Aufruf: bash scripts/release-zip.sh v1.0.0   → release/Projektwerk-v1.0.0.zip
set -euo pipefail
version="${1:?Version angeben, z. B. v1.0.0}"
root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/release"
stage="$(mktemp -d)/Projektwerk"
mkdir -p "$stage/programm" "$out"
cp "$root"/windows/zip-oberste-ebene/* "$stage/"
# Nur versionierte Dateien übernehmen (keine Datenbank, keine node_modules, keine lokale Konfiguration)
git -C "$root" ls-files -z | grep -zv -e '^\.github/' -e '^windows/zip-oberste-ebene/' \
  | (cd "$root" && xargs -0 cp --parents -t "$stage/programm")
rm -f "$out/Projektwerk-$version.zip"
(cd "$(dirname "$stage")" && zip -qr -X "$out/Projektwerk-$version.zip" Projektwerk)
echo "Fertig: release/Projektwerk-$version.zip"
