'use strict'
/**
 * Puts the pinned release of the Wireless Android Auto Mod and the source of
 * its GPL-2.0 driver into android-auto-mod/, which electron-builder ships next
 * to the app (extraResources). Version and checksums: app/lib/android-auto.js.
 *
 * Runs on npm install and skips files that are already in place.
 * Set ANDROID_AUTO_MOD_DIR=/path/to/folder to take both files from there
 * instead of downloading. Either way the checksums must match.
 */
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { RELEASE } = require('../app/lib/android-auto')

const dest = path.join(__dirname, '..', 'android-auto-mod')
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex')

async function read (name) {
  if (process.env.ANDROID_AUTO_MOD_DIR) return fs.readFileSync(path.join(process.env.ANDROID_AUTO_MOD_DIR, name))
  console.log(`android-auto-mod: downloading ${RELEASE.url}${name}`)
  const res = await fetch(RELEASE.url + name)
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

async function main () {
  const files = [RELEASE.zip, RELEASE.source]
  fs.mkdirSync(dest, { recursive: true })
  // Nothing of another version may end up in the installers
  for (const file of fs.readdirSync(dest)) {
    if (!files.some(({ name }) => name === file)) fs.rmSync(path.join(dest, file), { recursive: true })
  }
  for (const { name, sha256: expected } of files) {
    const target = path.join(dest, name)
    if (fs.existsSync(target) && sha256(fs.readFileSync(target)) === expected) continue
    const data = await read(name)
    const hash = sha256(data)
    if (hash !== expected) throw new Error(`${name}: checksum mismatch: expected ${expected}, got ${hash}`)
    fs.writeFileSync(target, data)
  }
  console.log(`android-auto-mod: ${RELEASE.version} ready in ${dest}`)
}

main().catch((err) => {
  console.error(`android-auto-mod: ${err.message}`)
  process.exit(1)
})
