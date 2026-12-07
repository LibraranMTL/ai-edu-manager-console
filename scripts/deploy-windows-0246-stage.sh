#!/usr/bin/env bash
set -Eeuo pipefail

root=/www/wwwroot/123.56.83.50
stage=/tmp/edu-win0246-20261208
backup=/www/backups/edu-win0246-20261208-prepromotion
test "$(readlink -f "$root/education")" = "$root/education"
test "$(readlink -f "$root/download")" = "$root/download"
test "$(readlink -f "$stage")" = "$stage"
test -d "$backup/education" && test -d "$backup/download"
test "$(python3 -c 'import json; print(json.load(open("/www/wwwroot/123.56.83.50/download/edu-manager-version.json"))["windowsVersionName"])')" = 0.24.5

cd "$stage"
sha256sum -c <<'SHA256'
daa8326ef0604a0f8c16d628863592facab8ee57cbc78a146128f9b721e410a3  AI-edu-manager-console-Windows-0.24.6-Setup.exe
e546fbeda4b5af74038ef646a7ed5c27af381021a596f84fe40197911cbad7f1  AI-edu-manager-console-Windows-0.24.6.exe
45fe7dff6c81472ef480671b82d0a45e95588bbc4f35560f398eac9baff69578  AI-edu-manager-console-Windows-0.24.6.zip
f3c6dbe3f3898afb8b572222dab7d43b66acdf4106e6d9cc7765e529993800b8  download.html
282020dc0d2b318efe672449cfa472e9d329b0dd3686146256c51385bedebfc8  download-en.html
6b0e056412bb7e25a33eabe26f2d53cfdc1f93e66c868ddccb1e1bde28bce7ee  windows-host-manual.html
6b0e056412bb7e25a33eabe26f2d53cfdc1f93e66c868ddccb1e1bde28bce7ee  windows-manual.html
dd8f817475f6cb4d8ba681a6db172476c9cfda780d079ed086d425551eee9056  windows-host-manual-en.html
b62a4c399e9809250ab1ed2c868fbead195862ba68d08fc8dba65de3e4bfcdca  edu-manager-version.json
SHA256

for name in AI-edu-manager-console-Windows-0.24.6-Setup.exe AI-edu-manager-console-Windows-0.24.6.exe AI-edu-manager-console-Windows-0.24.6.zip; do
  test ! -e "$root/download/$name"
done

rollback() {
  echo 'PROMOTION_FAILED_RESTORING_BACKUP' >&2
  for name in download.html download-en.html windows-host-manual.html windows-manual.html windows-host-manual-en.html edu-manager-version.json; do
    install -o root -g root -m 0644 "$backup/education/$name" "$root/education/.$name.rollback-0246"
    mv -f "$root/education/.$name.rollback-0246" "$root/education/$name"
  done
  install -o root -g root -m 0644 "$backup/download/edu-manager-version.json" "$root/download/.edu-manager-version.json.rollback-0246"
  mv -f "$root/download/.edu-manager-version.json.rollback-0246" "$root/download/edu-manager-version.json"
}
trap rollback ERR

for name in AI-edu-manager-console-Windows-0.24.6-Setup.exe AI-edu-manager-console-Windows-0.24.6.exe AI-edu-manager-console-Windows-0.24.6.zip; do
  install -o root -g root -m 0644 "$stage/$name" "$root/download/.$name.new-0246"
  mv -f "$root/download/.$name.new-0246" "$root/download/$name"
done
for name in windows-host-manual.html windows-manual.html windows-host-manual-en.html download.html download-en.html; do
  install -o root -g root -m 0644 "$stage/$name" "$root/education/.$name.new-0246"
  mv -f "$root/education/.$name.new-0246" "$root/education/$name"
done
install -o root -g root -m 0644 "$stage/edu-manager-version.json" "$root/education/.edu-manager-version.json.new-0246"
mv -f "$root/education/.edu-manager-version.json.new-0246" "$root/education/edu-manager-version.json"
install -o root -g root -m 0644 "$stage/edu-manager-version.json" "$root/download/.edu-manager-version.json.new-0246"
mv -f "$root/download/.edu-manager-version.json.new-0246" "$root/download/edu-manager-version.json"

test "$(sha256sum "$root/download/edu-manager-version.json" | cut -d' ' -f1)" = b62a4c399e9809250ab1ed2c868fbead195862ba68d08fc8dba65de3e4bfcdca
test "$(sha256sum "$root/education/download.html" | cut -d' ' -f1)" = f3c6dbe3f3898afb8b572222dab7d43b66acdf4106e6d9cc7765e529993800b8
test "$(sha256sum "$root/education/download-en.html" | cut -d' ' -f1)" = 282020dc0d2b318efe672449cfa472e9d329b0dd3686146256c51385bedebfc8
trap - ERR
echo 'WINDOWS_0246_PROMOTION_OK'
