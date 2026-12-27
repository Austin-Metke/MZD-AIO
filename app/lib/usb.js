/* jshint esversion:8, -W033, -W117, -W097 */
'use strict'
/** Find USB drives the car can read, check them and copy a build onto one. */
const fs = require('fs')
const fsp = require('fs/promises')
const { pipeline } = require('stream/promises')
const path = require('path')
const { execFile } = require('child_process')
const { LAUNCHER_NAME } = require('./launcher')
const { MARKER } = require('./android-auto')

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

/** USB drives and SD cards: [{ path, name, size, free, fileSystem, fat, gpt, readOnly }] */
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
        gpt: disk.partitionTableType === 'gpt',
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
 * The car starts tweaks.sh, run.sh or a .up package from the drive. Find the
 * ones the new build does not replace, or the car could install something else.
 * The same goes for the notes aio-start.sh reads to know what is on the drive.
 * Returns [{ file, aio }], aio is false when AIO did not write it.
 */
async function findOldScripts (from, to) {
  const found = []
  const build = (await fsp.readdir(from)).map((file) => file.toLowerCase())
  for (const file of await fsp.readdir(to).catch(() => [])) {
    if (build.includes(file.toLowerCase()) || file.startsWith('._')) continue
    if (/\.up$/i.test(file)) {
      found.push({ file, aio: file === LAUNCHER_NAME || /^cmu_dataretrieval\.up$/i.test(file) })
    } else if (/^(tweaks|run)\.sh$/i.test(file)) {
      const text = await fsp.readFile(path.join(to, file), 'utf8').catch(() => '')
      found.push({ file, aio: /MZD-AIO|cmu-autorun/i.test(text) })
    } else if ([MARKER, 'aio-tweaks.started'].includes(file)) {
      found.push({ file, aio: true })
    }
  }
  return found
}

/** Copy everything in from to the drive and check it. onProgress(done, total) in bytes */
async function copyBuild (from, to, onProgress = () => {}) {
  const files = await listFiles(from)
  const total = files.reduce((sum, { size }) => sum + size, 0)
  let done = 0
  for (const { file, size } of files) {
    const target = path.join(to, file)
    await fsp.mkdir(path.dirname(target), { recursive: true })
    // copyFile also copies the file mode, which fails on FAT32 drives on Linux
    await pipeline(fs.createReadStream(path.join(from, file)), fs.createWriteStream(target))
    done += size
    onProgress(done, total)
  }
  // macOS adds a ._ file to every copied file, which can keep the car from
  // finding the .up package
  if (process.platform === 'darwin') await removeMacFiles(to)
  const errors = await findCopyErrors(from, to)
  if (errors.length) throw new Error(`${errors.length} of ${files.length} files were not copied correctly, for example ${errors[0]}`)
}

async function removeMacFiles (dir) {
  for (const entry of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const file = path.join(dir, entry.name)
    if (entry.name.startsWith('._') || entry.name === '.DS_Store') await fsp.rm(file, { recursive: true, force: true }).catch(() => {})
    else if (entry.isDirectory() && !entry.name.startsWith('.')) await removeMacFiles(file)
  }
}

/** Write everything out and unmount the drive. Resolves to false when that did not work. */
async function eject (mount, platform = process.platform) {
  if (platform === 'darwin') {
    await removeMacFiles(mount)
    return (await run('/usr/sbin/diskutil', ['eject', mount])) !== ''
  }
  if (platform === 'win32') {
    const drive = mount.slice(0, 2)
    if (!/^[A-Z]:$/i.test(drive)) return false
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `(New-Object -ComObject Shell.Application).Namespace(17).ParseName('${drive}').InvokeVerb('Eject'); Start-Sleep 3`])
    return !(await fsp.stat(mount).catch(() => null))
  }
  // --mountpoint: --target would find the system disk when the drive is gone
  const device = (await run('findmnt', ['-n', '-o', 'SOURCE', '--mountpoint', mount])).trim()
  if (!device.startsWith('/dev/')) return false
  await run('sync', ['-f', mount])
  return (await run('udisksctl', ['unmount', '--no-user-interaction', '-b', device])) !== ''
}

module.exports = { listDrives, listFiles, copyBuild, findCopyErrors, findOldScripts, eject, isFat, parsers }
