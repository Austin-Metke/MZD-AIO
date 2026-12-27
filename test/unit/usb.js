'use strict'

const { expect } = require('chai')
const fs = require('fs')
const os = require('os')
const path = require('path')
const usb = require('../../app/lib/usb')

describe('(unit) usb', () => {
  let tmp
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-usb-')) })
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(tmp, file)), { recursive: true })
    fs.writeFileSync(path.join(tmp, file), text)
  }

  it('reads the file system of a mount point on every platform', () => {
    expect(usb.parsers.linux('/dev/sda1 / ext4 rw 0 0\n/dev/sdb1 /media/me/MY\\040USB vfat rw 0 0\n')).to.deep.equal({ '/': 'ext4', '/media/me/MY USB': 'vfat' })
    expect(usb.parsers.darwin('/dev/disk3s1 on / (apfs, sealed, local)\n/dev/disk4s1 on /Volumes/USB (1) (msdos, local, nodev)\n')).to.deep.equal({ '/': 'apfs', '/Volumes/USB (1)': 'msdos' })
    expect(usb.parsers.win32('C:|NTFS\r\nE:|FAT32\r\nF:|\r\n')).to.deep.equal({ 'C:\\': 'ntfs', 'E:\\': 'fat32', 'F:\\': '' })
  })

  it('only accepts FAT', () => {
    expect(['fat32', 'vfat', 'msdos', 'exfat', 'ntfs', 'apfs', null].map(usb.isFat)).to.deep.equal([true, true, true, false, false, false, null])
  })

  it('lists removable drives only', async () => {
    const disk = (extra) => ({ isSystem: false, isRemovable: false, isUSB: false, isCard: false, isReadOnly: false, size: 10, description: 'Kingston USB Device', mountpoints: [{ path: tmp }], ...extra })
    const list = async () => [disk({ isSystem: true, isUSB: true }), disk({ description: 'Second internal disk' }), disk({ isUSB: true }), disk({ isRemovable: true, mountpoints: [] })]
    const drives = await usb.listDrives({ list })
    expect(drives).to.have.lengthOf(1)
    expect(drives[0]).to.include({ path: tmp, name: 'Kingston' })
    expect(drives[0].free).to.be.above(0)
  })

  it('passes on a drive list error so the caller can show it', async () => {
    let error = null
    await usb.listDrives({ list: async () => { throw new Error('denied') } }).catch((e) => { error = e })
    expect(error.message).to.equal('denied')
  })

  it('finds files that were not copied completely', async () => {
    write('from/a.sh', 'abc')
    write('from/dir/b', '12345')
    write('from/dir/c', '1')
    write('to/a.sh', 'abc')
    write('to/dir/b', '123')
    expect((await usb.findCopyErrors(path.join(tmp, 'from'), path.join(tmp, 'to'))).sort()).to.deep.equal([path.join('dir', 'b'), path.join('dir', 'c')])
  })

  it('copies a build and reports the progress', async () => {
    write('from/a.sh', 'abc')
    write('from/dir/sub/b', '12345')
    const progress = []
    await usb.copyBuild(path.join(tmp, 'from'), path.join(tmp, 'to'), (...args) => progress.push(args))
    expect(fs.readFileSync(path.join(tmp, 'to/dir/sub/b'), 'utf8')).to.equal('12345')
    expect(progress[progress.length - 1]).to.deep.equal([8, 8])
  })

  it('finds what the car would still start from an earlier use of the drive', async () => {
    write('from/run.sh', 'new')
    write('from/new.up', '')
    write('to/run.sh', 'old')
    write('to/new.up', '')
    write('to/tweaks.sh', '# tweaks.sh - MZD-AIO-TI')
    write('to/cmu_dataretrieval.up', '')
    write('to/firmware 74.up', '')
    write('to/photo.jpg', '')
    const old = await usb.findOldScripts(path.join(tmp, 'from'), path.join(tmp, 'to'))
    expect(old.sort((a, b) => a.file < b.file ? -1 : 1)).to.deep.equal([
      { file: 'cmu_dataretrieval.up', aio: true }, { file: 'firmware 74.up', aio: false }, { file: 'tweaks.sh', aio: true }
    ])
  })

  it('finds the marks of an earlier build with the Android Auto mod', async () => {
    write('from/tweaks.sh', 'new')
    for (const file of ['aio-android-auto.txt', 'aio-tweaks.started', 'WAA-STEP3.cred']) write('to/' + file, 'x')
    const old = await usb.findOldScripts(path.join(tmp, 'from'), path.join(tmp, 'to'))
    // Not the Wi-Fi name of the mod, the phone keeps connecting to that
    expect(old.map(({ file }) => file).sort()).to.deep.equal(['aio-android-auto.txt', 'aio-tweaks.started'])
    expect(old.every(({ aio }) => aio)).to.equal(true)
  })

  it('does not claim to have ejected a folder that is no drive', async () => {
    expect(await usb.eject(path.join(tmp, 'nothing'), 'linux')).to.equal(false)
  })
})
