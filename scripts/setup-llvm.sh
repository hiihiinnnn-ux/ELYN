#!/usr/bin/env bash
set -euo pipefail
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_root"
url="$(node -p 'require("./toolchain.lock.json").linuxArchive.url')"
digest="$(node -p 'require("./toolchain.lock.json").linuxArchive.sha256')"
directory="$(node -p 'require("./toolchain.lock.json").linuxArchive.directory')"
archive="$repo_root/.tools/llvm-21.1.8-linux-x64.tar.xz"
destination="$repo_root/.tools/$directory"
if [[ -f "$destination/.elyn-setup-complete" ]]; then
  echo "LLVM already present: $destination"
  exit 0
fi
mkdir -p "$destination"
if [[ ! -f "$archive" ]]; then
  curl --fail --location --retry 2 --output "$archive" "$url"
fi
printf '%s  %s\n' "$digest" "$archive" | sha256sum --check
# Keep tools, Clang resources and shared libraries; omit large static SDK libraries.
tar --extract --xz --file "$archive" --strip-components=1 --directory "$destination" \
  --wildcards '*/bin/*' '*/lib/clang/*' '*/lib/*.so*'
for tool in llvm-as opt llc clang llvm-nm llvm-readobj; do
  test -x "$destination/bin/$tool"
done
printf '%s\n' "$digest" > "$destination/.elyn-setup-complete"
echo "Portable LLVM 21.1.8: $destination"
