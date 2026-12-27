/* jshint esversion:8, -W033, -W117, -W097 */
'use strict'
/**
 * Puts the Wireless Android Auto Mod on the USB drive, next to the tweaks.
 *
 * The mod has its own repository, which stays the only place it is developed:
 * https://github.com/Austin-Metke/wireless-android-auto-mod
 * AIO ships one release of it, unchanged. scripts/fetch-android-auto-mod.js
 * downloads it when AIO is built. To move to a newer release, change the
 * version and the two checksums below (they are in the release's SHA256SUMS).
 */
const crypto = require('crypto')
const fs = require('fs')
const fsp = require('fs/promises')
const path = require('path')
const zlib = require('zlib')

const VERSION = '1.6.6'
const RELEASE = {
  version: VERSION,
  url: `https://github.com/Austin-Metke/wireless-android-auto-mod/releases/download/v${VERSION}/`,
  zip: { name: `wireless-android-auto-mod-${VERSION}.zip`, sha256: 'f1332eac668d739586616cb6f6438257288a898cfcad39f45c4bdd98dcbdedec' },
  // The Wi-Fi dongle's driver is GPL-2.0: whoever hands it out has to hand out
  // its source as well, so this is shipped with the app
  source: { name: `8821au-driver-source-${VERSION}.tar.xz`, sha256: '32fc77e22ca3ab217aaa3221f278ee39e2c9f3067010f03f9f0364aa7eede598' }
}

// aio-start.sh offers the mod when this file is on the drive
const MARKER = 'aio-android-auto.txt'

// What settings.txt of the mod accepts, the first value is the mod's default
const SETTINGS = {
  wifi_band: ['5', '2.4'],
  touch: ['driving', 'parked', 'off'],
  video_fps: ['30', '60'],
  voice_tail: ['off', 'on'],
  logs: ['off', 'on'],
  crash_log: ['off', 'on'],
  ethernet_ssh: ['off', 'on']
}
const DEFAULTS = Object.fromEntries(Object.entries(SETTINGS).map(([key, values]) => [key, values[0]]))

// The same check resident.sh does in the car before it installs the key
const isPublicKey = (key) => /^(ssh-rsa|ssh-ed25519|ecdsa-sha2-nistp(256|384|521)) [A-Za-z0-9+/=]{20,}( [^\r\n]*)?$/.test(String(key || '').trim())

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex')

/** The mod's settings.txt with other values, its notes stay in place */
function settingsText (template, values = {}) {
  let text = template
  for (const [key, allowed] of Object.entries(SETTINGS)) {
    const value = String(values[key] === undefined ? allowed[0] : values[key])
    if (!allowed.includes(value)) throw new Error(`${key} can't be "${value}"`)
    const line = new RegExp(`^(${key} *= *)[^\\r\\n]*`, 'm')
    if (!line.test(text)) throw new Error(`settings.txt of the mod has no ${key}`)
    text = text.replace(line, `$1${value}`)
  }
  return text
}

/**
 * { name: contents } of the files in a zip. Read in memory because the mod's
 * launcher has a name of 253 characters, which not every computer can store.
 */
function readZip (data) {
  const files = {}
  const end = data.lastIndexOf('PK\x05\x06', undefined, 'latin1')
  let at = data.readUInt32LE(end + 16)
  for (let count = data.readUInt16LE(end + 10); count > 0; count--) {
    const method = data.readUInt16LE(at + 10)
    const packed = data.readUInt32LE(at + 20)
    const nameLength = data.readUInt16LE(at + 28)
    const local = data.readUInt32LE(at + 42)
    const name = data.toString('utf8', at + 46, at + 46 + nameLength)
    const start = local + 30 + data.readUInt16LE(local + 26) + data.readUInt16LE(local + 28)
    const contents = data.subarray(start, start + packed)
    files[name] = method === 8 ? zlib.inflateRawSync(contents) : contents
    at += 46 + nameLength + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32)
  }
  return files
}

/** Every file in PAYLOAD.SHA256 has to be there and match, the mod checks the same in the car */
function checkPayload (files) {
  for (const line of files['PAYLOAD.SHA256'].toString().trim().split('\n')) {
    const [hash, name] = line.split(/\s+/)
    if (!files[name] || sha256(files[name]) !== hash) throw new Error(`${name} of the Android Auto mod is damaged`)
  }
}

/** The files of the mod, from the folder with the release */
async function readRelease (from) {
  const data = await fsp.readFile(path.join(from, RELEASE.zip.name)).catch(() => null)
  if (!data) throw new Error(`${RELEASE.zip.name} is missing, reinstall the app`)
  if (sha256(data) !== RELEASE.zip.sha256) throw new Error(`${RELEASE.zip.name} is damaged, reinstall the app`)
  const files = readZip(data)
  checkPayload(files)
  return files
}

/**
 * Add the mod to a build. from: folder with the release, values: see SETTINGS,
 * sshKey: public key for ethernet_ssh.
 *
 * The files go to the top of the drive, not into a folder: the mod's scripts
 * remount the folder they are in and look for it in /proc/mounts, which only
 * works for the drive itself. Only its launcher is left out. The one AIO adds
 * starts both, two of them would ask two questions at the same time.
 */
async function addMod (from, dir, values = {}, sshKey = '') {
  const files = await readRelease(from)
  files['settings.txt'] = settingsText(files['settings.txt'].toString(), values)
  if (values.ethernet_ssh === 'on') {
    if (!isPublicKey(sshKey)) throw new Error('SSH over Ethernet needs your public key')
    files['WAA-SSH.pub'] = sshKey.trim() + '\n'
  }
  files[MARKER] = `Wireless Android Auto Mod ${VERSION}\nAIO offers it in the car because this file is here.\n`
  for (const [name, contents] of Object.entries(files)) {
    if (/\.up$/i.test(name)) continue
    const target = path.join(dir, name)
    // Both have an empty jci-autoupdate. Nothing else may replace a file of AIO.
    if (name !== 'jci-autoupdate' && fs.existsSync(target)) throw new Error(`${name} is already part of the build`)
    await fsp.writeFile(target, contents)
  }
}

module.exports = { RELEASE, MARKER, SETTINGS, DEFAULTS, addMod, readRelease, settingsText, isPublicKey }
