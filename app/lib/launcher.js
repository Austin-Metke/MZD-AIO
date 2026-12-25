/* jshint esversion:8, -W033, -W117, -W097 */
'use strict'
/**
 * Makes a USB drive that installs itself on firmware that no longer runs
 * scripts from USB (59.00.502 and newer): no keyboard, no terminal.
 *
 * The Mazda Connect update scanner puts the names of .up files on the drive
 * into a shell command, so a command inside the name runs. The method, the
 * way the name builds paths without "/" and the package contents come from
 * TouchTune by Miatafy, Copyright (C) 2026 Miatafy, GPL-3.0-or-later:
 * https://github.com/Miatafy/TouchTune
 */
const fsp = require('fs/promises')
const path = require('path')

// HOME is /root, so ${HOME%root} is a slash, which file names can't contain.
// AIO_ROOT is only set by the tests. No quotes: FAT32 does not allow them.
const LAUNCHER_NAME = '$(S=${HOME%root};for D in sda1 sdb1 sdc1 sdd1;do F=$AIO_ROOT${S}tmp${S}mnt${S}$D${S}aio-start.sh;[ -f $F ]&&{ sh $F;break;};done).up'

// The .up file has to look like an update package for the scanner to offer it
const PACKAGE_FILES = {
  'main_instructions.ini': `[Settings]
PackageID        = 1661843768
CompressionType  = NONE
TotalStepsCount  = 1

[Instructions]
Count = 1
1 = Execute, "bootstrap", "execute.ini", 1

[Instructions_Ext]
Count = 1
1 = Execute, "bootstrap", "execute.ini", 1

[DataStorage]
Count = 5
UPType = "Reinstall"
SubUPType = "Mass"
ReTransmit = "1"
NewPackage = "1"
CMUBoardType = "3"
`,
  'versions.ini': `[Settings]
CheckCompatibility = 1,"Compat_Section"
Labels = 2,"JCI_SW_VER","DisplayVersion"

[Compat_Section]
Count = 1
1 = CheckLabel,"JCI_SW_VER",1,"[>='MAZ_CMU-140_31.00.000']"

[JCI_SW_VER]
LabelName = "JCI_SW_VER"
LoadLocation = Custom

[DisplayVersion]
LabelName = "DisplayVersion"
LoadLocation = UP
LabelValue = "74.00.324"
`
}

function crc32 (data) {
  let crc = ~0
  for (const byte of data) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0)
  }
  return ~crc >>> 0
}

/** Uncompressed zip, byte for byte the same as the package in TouchTune */
function packageBytes () {
  const DATE = 0x5CD2 // 2026-06-18
  const TIME = 0x8CBA // 17:37:52
  const locals = []
  const central = []
  let offset = 0
  for (const [name, text] of Object.entries(PACKAGE_FILES)) {
    const data = Buffer.from(text, 'latin1')
    const shared = Buffer.alloc(26)
    shared.writeUInt16LE(20, 0) // version needed
    shared.writeUInt16LE(TIME, 6)
    shared.writeUInt16LE(DATE, 8)
    shared.writeUInt32LE(crc32(data), 10)
    shared.writeUInt32LE(data.length, 14)
    shared.writeUInt32LE(data.length, 18)
    shared.writeUInt16LE(name.length, 22)
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), shared, Buffer.from(name), data])
    const attributes = Buffer.alloc(14)
    attributes.writeUInt32LE((0o600 << 16) >>> 0, 6)
    attributes.writeUInt32LE(offset, 10)
    central.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x03', 'latin1'), shared, attributes, Buffer.from(name)]))
    locals.push(local)
    offset += local.length
  }
  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 'latin1')
  end.writeUInt16LE(central.length, 8)
  end.writeUInt16LE(central.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}

/**
 * Add the launcher to a build in dir. The older way to start (the
 * cmu_dataretrieval package) does nothing on these versions and a second
 * package could keep the launcher from being found, so it is removed.
 */
async function addLauncher (dir, startScript) {
  for (const file of ['cmu_dataretrieval.up', 'dataRetrieval_config.txt']) await fsp.rm(path.join(dir, file), { force: true })
  await fsp.writeFile(path.join(dir, 'jci-autoupdate'), '')
  await fsp.writeFile(path.join(dir, LAUNCHER_NAME), packageBytes())
  const script = await fsp.readFile(startScript, 'utf8')
  await fsp.writeFile(path.join(dir, 'aio-start.sh'), script.replace(/\r\n/g, '\n'))
}

module.exports = { addLauncher, packageBytes, LAUNCHER_NAME }
