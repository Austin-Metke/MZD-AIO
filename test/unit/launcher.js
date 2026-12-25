'use strict'

const { expect } = require('chai')
const { spawnSync } = require('child_process')
const crypto = require('crypto')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { addLauncher, packageBytes, LAUNCHER_NAME } = require('../../app/lib/launcher')

const tweaks = path.join(__dirname, '..', '..', 'app', 'files', 'tweaks')
const start = path.join(tweaks, 'aio-start.sh')
const shell = (process.env.AIO_TEST_SHELL || 'bash').split(' ')

describe('(unit) launcher', () => {
  let tmp, usb
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-launcher-'))
    usb = path.join(tmp, 'tmp', 'mnt', 'sdb1')
    fs.mkdirSync(usb, { recursive: true })
  })
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

  it('writes the same package as TouchTune 1.2.1', () => {
    // "@launcher" in PAYLOAD.SHA256 of TouchTune
    expect(crypto.createHash('sha256').update(packageBytes()).digest('hex')).to.equal('9e63488401fbb4c508776ce57426761587765cac99eb7b4f86d40ff45b3ed305')
  })

  it('has a file name FAT32 and Windows can store', () => {
    expect(LAUNCHER_NAME).to.not.match(/[<>:"/\\|?*]/)
    // Leaves room for a folder like C:\Users\<name>\Desktop\_copy_to_usb
    expect(LAUNCHER_NAME.length).to.be.below(180)
  })

  it('replaces the start files of older firmware', async () => {
    for (const file of ['cmu_dataretrieval.up', 'dataRetrieval_config.txt', 'tweaks.sh']) fs.writeFileSync(path.join(usb, file), 'x')
    await addLauncher(usb, start)
    expect(fs.readdirSync(usb).sort()).to.deep.equal([LAUNCHER_NAME, 'aio-start.sh', 'jci-autoupdate', 'tweaks.sh'].sort())
    expect(fs.statSync(path.join(usb, 'jci-autoupdate')).size).to.equal(0)
  })

  // Does what the car does: put the file name in a shell command
  const posix = process.platform === 'linux' ? it : it.skip
  function plugIn (answer, before = '') {
    const log = path.join(tmp, 'log')
    const dialog = path.join(tmp, 'dialog')
    fs.writeFileSync(dialog, `#!/bin/sh\necho "DIALOG $*" >> ${log}\nexit ${answer}\n`, { mode: 0o755 })
    const env = { PATH: process.env.PATH, HOME: '/root', AIO_ROOT: tmp, AIO_DIALOG: dialog, AIO_GUARD: path.join(tmp, 'guard'), AIO_AUTORUN: path.join(tmp, 'autorun') }
    const result = spawnSync(shell[0], [...shell.slice(1), '-c', `${before}\nmount() { :; }\necho checking ${LAUNCHER_NAME}`], { encoding: 'utf8', env })
    expect(result.stdout).to.equal('checking .up\n') // nothing of the install leaks into the scanner
    expect(fs.existsSync(path.join(tmp, 'guard'))).to.equal(before.includes('mkdir'))
    return fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : ''
  }

  posix('starts tweaks.sh after INSTALL', async () => {
    fs.writeFileSync(path.join(usb, 'tweaks.sh'), `echo "TWEAKS $AIO_CONFIRMED" >> ${tmp}/log; echo noise\n`)
    await addLauncher(usb, start)
    expect(plugIn(0)).to.match(/^DIALOG --confirm [^]*--ok-label=INSTALL --cancel-label=CANCEL\nTWEAKS 1\n$/)
    expect(fs.readFileSync(path.join(usb, 'aio-start.log'), 'utf8')).to.include('noise')
  })

  posix('changes nothing after CANCEL or when the dialog fails', async () => {
    fs.writeFileSync(path.join(usb, 'tweaks.sh'), `echo TWEAKS >> ${tmp}/log\n`)
    await addLauncher(usb, start)
    for (const answer of [1, 255]) expect(plugIn(answer)).to.not.include('TWEAKS')
  })

  posix('does not start twice', async () => {
    fs.writeFileSync(path.join(usb, 'tweaks.sh'), `echo TWEAKS >> ${tmp}/log\n`)
    await addLauncher(usb, start)
    expect(plugIn(0, `mkdir ${tmp}/guard`)).to.equal('')
  })

  posix('starts run.sh, unless autorun does that already', async () => {
    fs.writeFileSync(path.join(usb, 'run.sh'), `echo RUN >> ${tmp}/log\n`)
    await addLauncher(usb, start)
    expect(plugIn(0)).to.include('RUN')
    fs.rmSync(path.join(tmp, 'log'))
    fs.writeFileSync(path.join(tmp, 'autorun'), '')
    expect(plugIn(0)).to.equal('')
  })

  // Everything has to work with the touchscreen or the commander knob
  it('never asks for typed input in the car', () => {
    const scripts = fs.readdirSync(tweaks, { recursive: true }).filter((file) => /\.(sh|txt|autorun)$|autorun$/.test(file))
    expect(scripts.length).to.be.above(150)
    for (const file of scripts) {
      if (!fs.statSync(path.join(tweaks, file)).isFile()) continue
      const text = fs.readFileSync(path.join(tweaks, file), 'utf8')
      // "read" is fine when it reads from a file or pipe
      const reads = text.split('\n').filter((line) => /^\s*read\b/.test(line) && !line.includes('<'))
      expect(reads, file).to.deep.equal([])
      expect(text, file).to.not.match(/jci-dialog[^\n]*--(entry|password|text-input)/)
    }
  })
})
