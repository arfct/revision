#!/bin/sh
# Builds Revision's capture clients and sends them out. docs/releasing.md has the rest.
#
#   scripts/release.sh mac        --channel beta|stable [--notes FILE] [--dry-run]
#                                               a notarized zip on GitHub Releases, and
#                                               the Sparkle appcast on gh-pages
#   scripts/release.sh android    [--dry-run]   Play internal testing
#   scripts/release.sh extension  [--dry-run]   the Chrome Web Store, for review
#
# --dry-run builds and signs the same thing, into dist/, and sends nothing to
# anyone. For the Mac that includes Apple's notary service.
#
# The build number is scripts/build-number.sh's, so nothing is committed for a
# release. A release stops on uncommitted changes, a commit whose checks haven't
# all passed, and a build no higher than the newest one published. Only the Mac's
# beta channel releases a commit that isn't on main.
set -eu

usage() { sed -n '4,8p' "$0" | cut -c3- >&2; exit 2; }
fail() { echo "error: $*" >&2; exit 1; }

[ $# -ge 1 ] || usage
platform=$1; shift
case "$platform" in mac|android|extension) ;; *) usage ;; esac
channel= notes= dry=
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) dry=1; shift ;;
    --channel) [ "$platform" = mac ] && [ $# -ge 2 ] || usage; channel=$2; shift 2 ;;
    --notes) [ "$platform" = mac ] && [ $# -ge 2 ] || usage; notes=$2; shift 2 ;;
    *) usage ;;
  esac
done
if [ "$platform" = mac ]; then
  # Named each time: stable reaches every installed copy.
  case "$channel" in stable|beta) ;; *) fail "a Mac release needs --channel beta or --channel stable" ;; esac
  if [ -n "$notes" ]; then
    grep -q '[^[:space:]]' "$notes" || fail "no release notes in $notes"
    notes=$(cd "$(dirname "$notes")" && pwd)/$(basename "$notes")
  elif [ -z "$dry" ]; then
    fail "a Mac release needs --notes FILE, written for the people who install it"
  fi
fi

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
repo=arfct/revision
team=TVA9Z8LD95
relay=${REVISION_RELAY:-https://feedback.artifact.com}
git fetch -q origin main
head=$(git rev-parse HEAD)
build=$(scripts/build-number.sh)
version=$(sed -nE 's/^ *MARKETING_VERSION: "([0-9.]+)"$/\1/p' apple/FeedbackCapture/project.yml)
[ -n "$version" ] || fail "no MARKETING_VERSION in apple/FeedbackCapture/project.yml"
on_main=
if git merge-base --is-ancestor "$head" origin/main; then on_main=1; fi

if [ -z "$dry" ]; then
  [ -z "$(git status --porcelain --untracked-files=no)" ] || fail "uncommitted changes; a release must be a commit"
  [ -n "$on_main" ] || [ "$channel" = beta ] || fail "HEAD isn't on main; only the Mac's beta channel takes a branch"
  checks=$(gh api "repos/$repo/commits/$head/check-runs?per_page=100" \
    -q '.check_runs[] | "\(.conclusion // .status) \(.name)"') || fail "couldn't read the checks of $head"
  [ -n "$checks" ] || fail "$head has no checks; push it and wait for them"
  if echo "$checks" | grep -Ev '^(success|skipped|neutral) ' >&2; then fail "the checks above haven't passed on $head"; fi
fi

# 0 when build number $1 is higher than $2, comparing each part as a number.
higher() {
  awk -v a="$1" -v b="$2" 'BEGIN { n = split(a, x, "."); m = split(b, y, "."); if (m > n) n = m
    for (i = 1; i <= n; i++) { if (x[i] + 0 > y[i] + 0) exit 0; if (x[i] + 0 < y[i] + 0) exit 1 }
    exit 1 }'
}
newer_than() {
  higher "$build" "$1" || fail "build $build isn't higher than $2's $1"
}

echo "$platform $version ($build) from $(git rev-parse --short HEAD), relay $relay"
mkdir -p dist
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

if [ "$platform" = extension ]; then
  [ -d extension/node_modules ] || npm --prefix extension ci
  # A dry run on a branch takes main's count: the store's versions are whole numbers.
  zip=$(npm --prefix extension run --silent pack:store -- --build "${build%%.*}" | tail -1)
  echo "$zip"
  [ -z "$dry" ] || exit 0
  exec python3 scripts/chrome-web-store.py submit "$zip"
fi

if [ "$platform" = android ]; then
  [ -f android/keystore/keystore.properties ] || fail "no android/keystore/keystore.properties; the bundle would be unsigned"
  (cd android && ./gradlew -q :capture:bundleRelease -PversionCode="${build%%.*}" -Prevision.relay="$relay")
  aab=$root/dist/revision-$version-${build%%.*}.aab
  cp android/capture/build/outputs/bundle/release/capture-release.aab "$aab"
  jarsigner -verify "$aab" | grep -q '^jar verified' || fail "$aab isn't signed"
  echo "$aab"
  [ -z "$dry" ] || exit 0
  cd android && exec fastlane internal aab:"$aab" build:"$build"
fi

# Mac. Archived with the build number, the commit and the relay on the command
# line. Xcode's signed-in account does the signing.
project=apple/FeedbackCapture
packages=$root/$project/build/packages
archive=$work/Revision.xcarchive
git_dir=$(git rev-parse --absolute-git-dir)
site=$work/site
mkdir "$site"
# The appcast as published. The branch doesn't exist before the first release;
# any other failure stops here, since publishing without it drops its items.
parent= found=0
git ls-remote --exit-code --heads origin gh-pages >/dev/null 2>&1 || found=$?
if [ "$found" = 0 ]; then
  git fetch -q origin gh-pages
  parent=$(git rev-parse FETCH_HEAD)
  git archive "$parent" | tar -x -C "$site"
elif [ "$found" != 2 ]; then
  fail "couldn't read gh-pages from origin"
fi
if [ -z "$dry" ] && [ -f "$site/appcast.xml" ]; then
  for published in $(sed -nE 's/.*<sparkle:version>([0-9.]+)<.*/\1/p' "$site/appcast.xml"); do
    newer_than "$published" "the appcast"
  done
fi

# The extension the app carries, numbered as the store's package of this commit would be.
[ -d extension/node_modules ] || npm --prefix extension ci
npm --prefix extension run --silent stage:mac -- --build "${build%%.*}"
(cd "$project" && xcodegen generate --quiet)
xcodebuild -quiet -project "$project/FeedbackCapture.xcodeproj" -scheme FeedbackCapture -configuration Release \
  -destination "generic/platform=macOS" -archivePath "$archive" -clonedSourcePackagesDirPath "$packages" \
  CODE_SIGN_STYLE=Automatic CODE_SIGN_IDENTITY="Apple Development" DEVELOPMENT_TEAM="$team" \
  CURRENT_PROJECT_VERSION="$build" REVISION_COMMIT="$head" REVISION_RELAY="$relay" \
  -allowProvisioningUpdates archive
plist=$archive/Products/Applications/Revision.app/Contents/Info.plist
[ "$(plutil -extract CFBundleVersion raw "$plist")" = "$build" ] || fail "the app isn't numbered $build"
[ "$(plutil -extract RevisionRelay raw "$plist")" = "$relay" ] || fail "the app's relay isn't $relay"

carried=$archive/Products/Applications/Revision.app/Contents/Resources/Extension/manifest.json
[ "$(plutil -extract version raw "$carried")" = "$(plutil -extract version raw extension/manifest.json).${build%%.*}" ] || fail "the app's extension isn't numbered ${build%%.*}"

plutil -create xml1 "$work/export.plist"
plutil -insert method -string developer-id "$work/export.plist"
plutil -insert destination -string upload "$work/export.plist"
plutil -insert signingStyle -string automatic "$work/export.plist"
plutil -insert teamID -string "$team" "$work/export.plist"
xcodebuild -quiet -exportArchive -archivePath "$archive" -exportOptionsPlist "$work/export.plist" \
  -exportPath "$work/upload" -allowProvisioningUpdates >"$work/export.log" 2>&1 || { cat "$work/export.log" >&2; exit 1; }
# Until the notary service has answered, the export reports the archive as
# still processing. Ten minutes, then this fails rather than hangs.
tries=0
until xcodebuild -exportNotarizedApp -archivePath "$archive" -exportPath "$work/notarized" \
    -allowProvisioningUpdates >"$work/notary.log" 2>&1; do
  tries=$((tries + 1))
  [ "$tries" -lt 40 ] || { cat "$work/notary.log" >&2; fail "no notarization ticket after 10 minutes"; }
  sleep 15
done
app=$work/notarized/Revision.app
xcrun stapler validate -q "$app"
spctl --assess --type execute "$app"
codesign --verify --deep --strict "$app"

tag=v$version-$build
mkdir "$work/release"
# One name in every release, so releases/latest/download/Revision.zip is always the newest stable one.
zip=$work/release/Revision.zip
# Without these flags ditto stores extended attributes as ._ entries, which some
# unzip tools leave in the bundle, breaking its signature.
ditto -c -k --norsrc --noextattr --keepParent "$app" "$zip"

# generate_appcast adds the zip to the published appcast, signed with this app's
# own Sparkle key. It refuses a key that isn't the public one in the app.
sparkle=$packages/artifacts/sparkle/Sparkle/bin
(umask 077; "$sparkle/generate_keys" --account revision -x "$work/sparkle.key" >/dev/null)
[ ! -f "$site/appcast.xml" ] || cp "$site/appcast.xml" "$work/release/"
[ -z "$notes" ] || cp "$notes" "$work/release/Revision.md"
set --
[ "$channel" = stable ] || set -- --channel "$channel"
"$sparkle/generate_appcast" --ed-key-file "$work/sparkle.key" --embed-release-notes --maximum-deltas 0 "$@" \
  --download-url-prefix "https://github.com/$repo/releases/download/$tag/" \
  --link https://revision.fyi "$work/release"
rm -f "$work/sparkle.key"
grep -q "releases/download/$tag/Revision.zip.*edSignature\|edSignature.*releases/download/$tag/" "$work/release/appcast.xml" \
  || fail "the appcast has no signed item for $tag"

out=$root/dist/mac-$version-$build
rm -rf "$out"
mkdir "$out"
cp "$zip" "$work/release/appcast.xml" "$out/"
echo "$out"
[ -z "$dry" ] || exit 0

# The release first: the appcast names its zip.
[ "$channel" = stable ] && latest=--latest || latest=--prerelease
gh release create "$tag" "$zip" --repo "$repo" --target "$head" --title "Revision $version ($build) for Mac" \
  --notes-file "$notes" "$latest"

cp "$work/release/appcast.xml" "$site/"
touch "$site/.nojekyll" # Pages would otherwise run the files through Jekyll.
export GIT_INDEX_FILE="$work/index" # The checkout's own index is left alone.
(cd "$site" && git --git-dir="$git_dir" --work-tree=. add -A)
commit=$(git commit-tree "$(git write-tree)" ${parent:+-p "$parent"} -m "Revision $version ($build), $channel")
git push -q origin "$commit:refs/heads/gh-pages"
echo "published $tag on $channel"
