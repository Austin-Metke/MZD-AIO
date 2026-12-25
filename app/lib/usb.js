/* jshint esversion:8, -W033, -W117, -W097 */
'use strict'
/** Find USB drives the car can read, check them and copy a build onto one. */
const fsp = require('fs/promises')
const path = require('path')
const { execFile } = require('child_process')

const run = (file, args) => new Promise((resolve) => {
  execFile(file, args, { timeout: 10000, windowsHide: true }, (err, stdout) => resolve(err ? '' : String(stdout)))
})

// Each parser returns { mount point: file system name in lower case }
const parsers = {
  // /proc/mounts writes spaces and backslashes in paths as octal (\040)
  linux (text) {
    const mounts = {}
    for (const line of text.split('\n')) {
      const [, mount, type] = line.split(' ')
      if (type) mounts[mount.replace(/\\([0-7]{3})/g, (m, code) => String.fromCharCode(parseInt(code, 8)))] = type.toLowerCase()
    }
    return mounts
  },
  // /dev/disk2s1 on /Volumes/MY USB (msdos, local, nodev, nosuid, noowners)
  darwin (text) {
    const mounts = {}
    for (const line of text.split('\n')) {
      const match = /^\S+ on (.+) \(([^,)]+)[^()]*\)$/.exec(line.trim())
      if (match) mounts[match[1]] = match[2].toLowerCase()
    }
    return mounts
  },
  // E:|FAT32
  win32 (text) {
    const mounts = {}
    for (const line of text.split('\n')) {
      const match = /^([A-Z]:)\|(\S*)/i.exec(line.trim())
      if (match) mounts[match[1].toUpperCase() + '\\'] = match[2].toLowerCase()
    }
    return mounts
  }
}

async function fileSystems (platform) {
  if (platform === 'linux') return parsers.linux(await fsp.readFile('/proc/mounts', 'utf8').catch(() => ''))
  if (platform === 'darwin') return parsers.darwin(await run('/sbin/mount', []))
  if (platform === 'win32') {
    return parsers.win32(await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      'Get-CimInstance Win32_LogicalDisk | ForEach-Object { $_.DeviceID + "|" + $_.FileSystem }']))
  }
  return {}
}

/**
 * Can the car use this file system? Linux and macOS call every FAT version
 * the same, those are fine. null when the system did not tell.
 */
function isFat (fileSystem) {
  if (!fileSystem) return null
  return ['fat32', 'fat', 'vfat', 'msdos'].includes(fileSystem)
}

/** USB drives and SD cards: [{ path, name, size, free, fileSystem, fat }] */
async function listDrives (drivelist, platform = process.platform) {
  const disks = (await drivelist.list()).filter((disk) => !disk.isSystem && (disk.isRemovable || disk.isUSB || disk.isCard))
  if (!disks.length) return []
  const types = await fileSystems(platform)
  const drives = []
  for (const disk of disks) {
    for (const mount of disk.mountpoints || []) {
      if (!mount.path) continue
      const stats = await fsp.statfs(mount.path).catch(() => null)
      const fileSystem = types[platform === 'win32' ? mount.path.toUpperCase() : mount.path] || null
      drives.push({
        path: mount.path,
        name: mount.label || String(disk.description || '').replace(' USB Device', '').trim() || 'USB drive',
        size: stats ? stats.blocks * stats.bsize : disk.size,
        free: stats ? stats.bavail * stats.bsize : null,
        fileSystem,
        fat: isFat(fileSystem),
        readOnly: !!disk.isReadOnly
      })
    }
  }
  return drives
}

/** [{ file: path relative to dir, size }] of every file below dir */
async function listFiles (dir) {
  const files = []
  for (const entry of await fsp.readdir(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue
    const file = path.join(entry.parentPath, entry.name)
    files.push({ file: path.relative(dir, file), size: (await fsp.stat(file)).size })
  }
  return files
}

/** Files of the build in `from` that are missing or have another size in `to` */
async function findCopyErrors (from, to) {
  const errors = []
  for (const { file, size } of await listFiles(from)) {
    const copy = await fsp.stat(path.join(to, file)).catch(() => null)
    if (!copy || copy.size !== size) errors.push(file)
  }
  return errors
}

/**
 * The car runs tweaks.sh or run.sh from the drive. Find one the new build does
 * not replace, or the car could install the previous build again.
 * Returns [{ file, aio }], aio is false when AIO did not write it.
 */
async function findOldScripts (from, to) {
  const found = []
  for (const file of ['tweaks.sh', 'run.sh']) {
    if (await fsp.stat(path.join(from, file)).catch(() => null)) continue
    const text = await fsp.readFile(path.join(to, file), 'utf8').catch(() => null)
    if (text !== null) found.push({ file, aio: /MZD-AIO|cmu-autorun/i.test(text) })
  }
  return found
}

module.exports = { listDrives, listFiles, findCopyErrors, findOldScripts, isFat, parsers }
