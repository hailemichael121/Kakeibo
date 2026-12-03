import { readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
const version = pkg.version
const site = path.join(root, 'portfolio latest/files')
const downloads = path.join(site, 'downloads')
const manifestPath = path.join(downloads, 'SHA256SUMS')
const manifest = await readFile(manifestPath, 'utf8')
const hashes = new Map()
for (const line of manifest.trim().split('\n')) {
  const match = /^([0-9a-f]{64}) {2}(.+)$/.exec(line)
  if (match) hashes.set(match[2], match[1])
}

const mb = async (name) => {
  const file = path.join(downloads, name)
  const { size } = await stat(file)
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

const apk = 'Kakeibo.apk'
const appimage = `Kakeibo-${version}.AppImage`
const deb = `kakeibo_${version}_amd64.deb`
const win = `Kakeibo-Setup-${version}.exe`
const hasWin = hashes.has(win)

const files = [
  path.join(site, 'index.html'),
  path.join(site, 'downloads.html'),
  path.join(site, 'practice.html'),
  path.join(site, 'story.html'),
  path.join(site, 'site.js'),
]

const prevVersion = version.replace(/(\d+)$/, (n) => String(Number(n) - 1))

for (const file of files) {
  let text = await readFile(file, 'utf8')
  text = text.replaceAll(`Kakeibo-${prevVersion}.AppImage`, appimage)
  text = text.replaceAll(`kakeibo_${prevVersion}_amd64.deb`, deb)
  text = text.replaceAll(`Version ${prevVersion}`, `Version ${version}`)
  text = text.replaceAll(`version ${prevVersion}`, `version ${version}`)
  if (hasWin) {
    text = text.replace(/Kakeibo-Setup-\d+\.\d+\.\d+\.exe/g, win)
  }
  if (file.endsWith('downloads.html')) {
    text = text.replace(/(<code id="hash-apk">)[0-9a-f]{64}(<\/code>)/, `$1${hashes.get(apk)}$2`)
    text = text.replace(/(<code id="hash-appimage">)[0-9a-f]{64}(<\/code>)/, `$1${hashes.get(appimage)}$2`)
    text = text.replace(/(<code id="hash-deb">)[0-9a-f]{64}(<\/code>)/, `$1${hashes.get(deb)}$2`)
    if (hasWin) {
      text = text.replace(/(<code id="hash-windows">)[0-9a-f]{64}(<\/code>)/, `$1${hashes.get(win)}$2`)
    }
    const apkSize = await mb(apk)
    const imgSize = await mb(appimage)
    const debSize = await mb(deb)
    text = text.replace(/(<h3>Kakeibo\.apk<\/h3>\s*<p>)Version [^·]+ · [^<]+/, `$1Version ${version} · ${apkSize}`)
    text = text.replace(new RegExp(`(<h3>${appimage.replace('.', '\\.')}<\\/h3>\\s*<p>)Version [^·]+ · [^<]+`), `$1Version ${version} · ${imgSize}`)
    text = text.replace(new RegExp(`(<h3>${deb.replace('.', '\\.')}<\\/h3>\\s*<p>)Version [^·]+ · [^<]+`), `$1Version ${version} · ${debSize}`)
  }
  if (file.endsWith('site.js')) {
    text = text.replace(/expected: "[0-9a-f]{64}",\s*\n\s*verify:/, `expected: "${hashes.get(apk)}",\n          verify:`)
    const appHash = hashes.get(appimage)
    const debHash = hashes.get(deb)
    if (appHash) {
      text = text.replace(/command: "sha256sum Kakeibo-[^"]+",\s*\n\s*expected: "[0-9a-f]{64}"/, `command: "sha256sum ${appimage}",\n          expected: "${appHash}"`)
    }
    if (debHash) {
      text = text.replace(/command: "sha256sum kakeibo_[^"]+",\s*\n\s*expected: "[0-9a-f]{64}"/, `command: "sha256sum ${deb}",\n          expected: "${debHash}"`)
    }
  }
  await writeFile(file, text)
}

console.log(`Synced portfolio pages to version ${version}.`)