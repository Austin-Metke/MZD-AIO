'use strict'

const { expect } = require('chai')
const crypto = require('crypto')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { RELEASE, MARKER, SETTINGS, DEFAULTS, addMod, readRelease, settingsText, isPublicKey } = require('../../app/lib/android-auto')

const release = path.join(__dirname, '..', '..', 'android-auto-mod')
const KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDummyDummyDummyDummyDummyDummyDummyDummy me@pc'
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const failure = (promise) => promise.then(() => '', (error) => error.message)

describe('(unit) Android Auto mod', () => {
  let tmp
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-mod-')) })
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

  it('adds the release unchanged, except its launcher', async () => {
    await addMod(release, tmp)
    const files = await readRelease(release)
    const launchers = Object.keys(files).filter((name) => name.endsWith('.up'))
    expect(launchers).to.have.lengthOf(1)
    expect(fs.readdirSync(tmp).sort()).to.deep.equal([...Object.keys(files).filter((name) => name !== launchers[0]), MARKER].sort())
    // The mod checks this list in the car before it changes anything
    const payload = fs.readFileSync(path.join(tmp, 'PAYLOAD.SHA256'), 'utf8').trim().split('\n')
    expect(payload).to.have.lengthOf(21)
    for (const line of payload) {
      const [hash, name] = line.split(/\s+/)
      expect(sha256(path.join(tmp, name)), name).to.equal(hash)
    }
    // The licences and where to get the source stay with it
    for (const name of ['LICENSE', 'GPL-2.0.txt', 'NOTICE', 'SOURCE.txt']) expect(fs.existsSync(path.join(tmp, name)), name).to.equal(true)
  })

  it('has the source of the GPL-2.0 driver to ship with the app', () => {
    expect(sha256(path.join(release, RELEASE.source.name))).to.equal(RELEASE.source.sha256)
    const { build } = require('../../package.json')
    expect(build.extraResources).to.include('android-auto-mod/**/*')
  })

  it('knows every setting of the mod and its defaults', async () => {
    const template = (await readRelease(release))['settings.txt'].toString()
    const found = [...template.matchAll(/^([a-z_]+) *= *(\S+)/gm)].map(([, key, value]) => [key, value])
    expect(Object.fromEntries(found)).to.deep.equal(DEFAULTS)
    expect(settingsText(template)).to.equal(template)
  })

  it('writes the chosen settings and leaves the notes alone', async () => {
    const values = { ...Object.fromEntries(Object.entries(SETTINGS).map(([key, all]) => [key, all[all.length - 1]])) }
    await addMod(release, tmp, values, KEY)
    const text = fs.readFileSync(path.join(tmp, 'settings.txt'), 'utf8')
    for (const [key, value] of Object.entries(values)) expect(text).to.match(new RegExp(`^${key} *= ${value.replace('.', '\\.')}\\r?$`, 'm'))
    const template = (await readRelease(release))['settings.txt'].toString()
    expect(text.split('\n').filter((line) => line.startsWith('#'))).to.deep.equal(template.split('\n').filter((line) => line.startsWith('#')))
    expect(fs.readFileSync(path.join(tmp, 'WAA-SSH.pub'), 'utf8')).to.equal(KEY + '\n')
  })

  it('does not accept a setting the mod would not understand', async () => {
    expect(await failure(addMod(release, tmp, { touch: 'always' }))).to.include('touch')
    expect(await failure(addMod(release, tmp, { ethernet_ssh: 'on' }))).to.include('public key')
    expect(fs.readdirSync(tmp)).to.deep.equal([])
  })

  it('only takes a public key', () => {
    expect([KEY, 'ssh-rsa ' + 'A'.repeat(300), `${KEY}\n`].map(isPublicKey)).to.deep.equal([true, true, true])
    expect(['', undefined, '-----BEGIN OPENSSH PRIVATE KEY-----', 'ssh-ed25519 short', `${KEY}\n${KEY}`].map(isPublicKey)).to.deep.equal([false, false, false, false, false])
  })

  it('stops when the release is missing or damaged, or a file is already there', async () => {
    expect(await failure(addMod(path.join(tmp, 'nothing'), tmp))).to.include('is missing')
    fs.writeFileSync(path.join(tmp, RELEASE.zip.name), 'damaged')
    expect(await failure(addMod(tmp, tmp))).to.include('is damaged')
    fs.writeFileSync(path.join(tmp, 'boot.sh'), 'of someone else')
    expect(await failure(addMod(release, tmp))).to.include('boot.sh is already part of the build')
  })
})
