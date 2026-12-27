/* global usb */
'use strict'

// Launches the real app with Playwright and compiles a small set of tweaks.
// Settings and output live in a temp folder. Headless Linux needs a display:
// run under xvfb-run.
const { expect } = require('chai')
const { _electron: electron } = require('playwright-core')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { LAUNCHER_NAME } = require('../../app/lib/launcher')
const pjson = require('../../app/package.json')

const repo = path.join(__dirname, '..', '..')
const tweaks = path.join(repo, 'app', 'files', 'tweaks')

describe('(integration) MZD-AIO-TI', function () {
  this.timeout(120000)

  let tmp, out, app, page
  const pageErrors = []

  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-integration-'))
    out = path.join(tmp, 'out')
    const userData = path.join(tmp, 'userData')
    const cwd = path.join(tmp, 'run')
    fs.mkdirSync(out)
    fs.mkdirSync(userData)
    fs.mkdirSync(cwd)
    // Point _copy_to_usb at the temp folder and skip the first-run dialogs
    fs.writeFileSync(path.join(userData, 'aio-persist.json'), JSON.stringify({
      copyFolderLocation: out, visits: 1, updateVer: 290, updated: true
    }))

    // AIO_APP: test a packaged app instead of the source folder
    const args = [`--user-data-dir=${userData}`]
    if (process.getuid && process.getuid() === 0) args.push('--no-sandbox')
    app = await electron.launch(process.env.AIO_APP
      ? { executablePath: path.resolve(repo, process.env.AIO_APP), args, cwd }
      : { executablePath: require('electron'), args: [path.join(repo, 'app'), ...args], cwd })
    page = await app.firstWindow()
    page.setDefaultTimeout(15000)
    page.on('pageerror', (err) => pageErrors.push(err.message))
    await page.waitForSelector('#nextStep')
  })

  after(async () => {
    if (app) await app.close()
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('opens the main window with the tweak list', async () => {
    expect(await page.evaluate(() => document.querySelector('#mzd-title').textContent)).to.include(`v${pjson.version}`)
    expect(await page.evaluate(() => document.querySelectorAll('input[id^="IN"]').length)).to.be.above(20)
    // The window is shown once the page has loaded completely
    const visible = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible())
    for (let i = 0; i < 100 && !await visible(); i++) await page.waitForTimeout(100)
    expect(await visible()).to.equal(true)
    expect(pageErrors).to.deep.equal([])
  })

  async function reload () {
    await page.reload()
    await page.waitForSelector('#nextStep')
    // Never offer the drives of the computer that runs the tests
    await page.evaluate(() => { usb.listDrives = async () => [] })
  }

  // Go through the steps with the given firmware and tweaks and build
  async function compile (selectors, firmware = '74') {
    await reload()
    await page.locator(`.fw-card:has(#FW${firmware.replace('.', '\\.')})`).click()
    await page.click('#nextStep')
    await page.evaluate((ids) => { for (const id of ids) document.querySelector(id).click() }, selectors)
    await page.click('#nextStep')
    await page.click('#nextStep')
    await page.click('#compileButton')
    await page.waitForSelector('#buildPanel[data-state="drives"], #buildPanel[data-state="failed"]', { timeout: 90000 })
    const log = await page.evaluate(() => document.querySelector('.bp-details').textContent)
    expect(await page.evaluate(() => document.querySelector('#buildPanel').dataset.state), log).to.equal('drives')
  }
  // For people who want to see the new screens without building the app
  async function screenshot (name) {
    const folder = path.join(repo, 'releases', 'screenshots')
    fs.mkdirSync(folder, { recursive: true })
    await page.screenshot({ path: path.join(folder, `${name}.png`) })
  }
  const built = (...file) => path.join(out, '_copy_to_usb', ...file)

  it('compiles the selected tweaks into _copy_to_usb', async () => {
    await compile(['#IN1', '#backupJCI']) // Touchscreen while moving, JCI backup

    const script = fs.readFileSync(built('tweaks.sh'), 'utf8')
    expect(script).to.not.include('\r\n')
    for (const tweak of ['00_intro.txt', '00_backup.txt', '01_touchscreen-i.txt', '00_end.txt']) {
      const content = fs.readFileSync(path.join(tweaks, tweak), 'utf8').replace(/\r\n/g, '\n')
      expect(script, tweak).to.include(content)
    }
    // The launcher starts it without a keyboard
    expect(fs.existsSync(built(LAUNCHER_NAME))).to.equal(true)
    expect(fs.readFileSync(built('aio-start.sh'), 'utf8')).to.equal(fs.readFileSync(path.join(tweaks, 'aio-start.sh'), 'utf8').replace(/\r\n/g, '\n'))
    expect(fs.statSync(built('jci-autoupdate')).size).to.equal(0)
    expect(fs.existsSync(built('cmu_dataretrieval.up'))).to.equal(false)
    expect(script).to.include('ALLOW_UNTESTED=0')
    expect(script.indexOf('v74_')).to.be.above(-1)
    expect(pageErrors).to.deep.equal([])
  })

  it('shows what to do in the car', async () => {
    await page.evaluate(() => { window.openCopyFolder = () => {} })
    await page.click('[data-act="folder"]')
    expect(await page.locator('.bp-steps').textContent()).to.include('INSTALL')
    await page.click('[data-act="close"]')
    expect(await page.locator('#stepBuild').isVisible()).to.equal(true)
    expect(pageErrors).to.deep.equal([])
  })

  it('builds the start files older firmware needs', async () => {
    await compile(['#IN1'], '59.4')
    expect(fs.existsSync(built('cmu_dataretrieval.up'))).to.equal(true)
    expect(fs.existsSync(built(LAUNCHER_NAME))).to.equal(false)
  })

  it('does not offer tweaks that break the firmware', async () => {
    await reload()
    const disabled = () => page.evaluate(() => ['IN25', 'IN10', 'IN1', 'UN25', 'INandroidAuto', 'UNandroidAuto'].filter((id) => document.getElementById(id).disabled))
    await page.locator('.fw-card:has(#FW74)').click()
    expect(await disabled()).to.deep.equal(['IN25', 'IN10'])
    await page.locator('.fw-card:has(#FW58)').click()
    expect(await disabled()).to.deep.equal(['INandroidAuto', 'UNandroidAuto'])
    await page.evaluate(() => document.querySelector('#IN25').click())
    await page.locator('.fw-card:has(#FW74)').click()
    expect(await page.evaluate(() => document.querySelector('#IN25').checked), 'chosen tweak is dropped').to.equal(false)
  })

  it('builds a drive with only the Android Auto mod', async () => {
    await reload()
    await page.locator('.fw-card:has(#FW74)').click()
    await page.click('#nextStep')
    await page.evaluate(() => document.querySelector('#INandroidAuto').scrollIntoView({ block: 'center' }))
    await page.evaluate(() => document.querySelector('#INandroidAuto').click())
    await screenshot('1-choose')
    await page.click('#nextStep')
    expect(await page.evaluate(() => [...document.querySelectorAll('.aa-settings select')].map((select) => select.selectedOptions[0].text)))
      .to.deep.equal(['5 GHz', 'Also while driving', '30', 'Off', 'Off', 'Off', 'Off'])
    await page.selectOption('#aaTouch', 'parked')
    await page.selectOption('#aaFps', '60')
    await page.locator('#androidAutoOptions').scrollIntoViewIfNeeded()
    await screenshot('2-settings')
    await page.click('#nextStep')
    await page.click('#compileButton')
    await page.waitForSelector('#buildPanel[data-state="drives"], #buildPanel[data-state="failed"]')
    expect(await page.evaluate(() => document.querySelector('#buildPanel').dataset.state)).to.equal('drives')

    expect(fs.existsSync(built('tweaks.sh')), 'no tweaks').to.equal(false)
    expect(fs.readdirSync(built()).filter((file) => file.endsWith('.up'))).to.deep.equal([LAUNCHER_NAME])
    expect(fs.readFileSync(built('settings.txt'), 'utf8')).to.match(/^touch *= parked\r?$/m)
    expect(fs.readFileSync(built('settings.txt'), 'utf8')).to.match(/^video_fps *= 60\r?$/m)
    expect(fs.existsSync(built('resident.sh'))).to.equal(true)
    await page.evaluate(() => { window.openCopyFolder = () => {} })
    await page.click('[data-act="folder"]')
    const steps = await page.locator('.bp-steps').textContent()
    expect(steps).to.include('dongle')
    expect(steps).to.not.include('Install the tweaks')
    await screenshot('3-in-the-car')
    expect(pageErrors).to.deep.equal([])
  })

  it('builds a drive with tweaks and the Android Auto mod', async () => {
    await compile(['#IN1', '#INandroidAuto', '#IN17']) // Touchscreen, Android Auto, video player
    expect(fs.readFileSync(built('tweaks.sh'), 'utf8')).to.include('v74_disclaimer_install')
    for (const file of ['aio-android-auto.txt', 'install-patches.sh', 'aio-start.sh', 'config']) expect(fs.existsSync(built(file)), file).to.equal(true)
    expect(await page.evaluate(() => document.querySelector('#androidAutoNotes').textContent)).to.include('video player')
    await page.evaluate(() => { window.openCopyFolder = () => {} })
    await page.click('[data-act="folder"]')
    expect(await page.locator('.bp-steps').textContent()).to.include('Open Wireless Android Auto?')
    expect(pageErrors).to.deep.equal([])
  })

  it('asks for a public key before it builds SSH access', async () => {
    await reload()
    await page.locator('.fw-card:has(#FW74)').click()
    await page.click('#nextStep')
    await page.evaluate(() => document.querySelector('#INandroidAuto').click())
    await page.click('#nextStep')
    await page.selectOption('#aaSsh', 'on')
    await page.fill('#aaKey', 'not a key')
    await page.click('#nextStep')
    await page.click('#compileButton')
    await page.waitForSelector('.bootbox-alert :text("No public key")')
    expect(await page.locator('#aaKey').isVisible(), 'back at the options').to.equal(true)
    expect(await page.evaluate(() => document.querySelector('#buildPanel')?.dataset.state === 'building')).to.equal(false)
    expect(pageErrors).to.deep.equal([])
  })

  it('shows the old headunit app only for firmware it works on', async () => {
    for (const [firmware, cards] of [['59.4', 1], ['74', 0]]) {
      await reload()
      await page.locator(`.fw-card:has(#FW${firmware.replace('.', '\\.')})`).click()
      await page.evaluate(() => document.querySelector('.aio-menu [ng-click="autorestore(\'usbmods\')"]').click())
      await page.waitForSelector('#compileUsbMods')
      expect(await page.locator('.mod-title:text("Android Auto Headunit App")').count(), firmware).to.equal(cards)
    }
    expect(pageErrors).to.deep.equal([])
  })

  it('copies a build to a drive and warns about other installers on it', async () => {
    const drive = path.join(tmp, 'drive')
    fs.mkdirSync(drive)
    fs.writeFileSync(path.join(drive, 'other.up'), '')
    await compile(['#IN1'])
    await page.evaluate((mount) => { usb.listDrives = async () => [{ path: mount, name: 'Test drive', size: 16e9, free: 15e9, fileSystem: 'vfat', fat: true, gpt: false, readOnly: false }] }, drive)
    await page.waitForSelector('.bp-drive input:checked')
    await page.click('[data-act="copy"]')
    await page.waitForSelector('[data-act="replace"]')
    expect(fs.existsSync(path.join(drive, 'tweaks.sh')), 'nothing copied yet').to.equal(false)
    await page.click('[data-act="replace"]')
    await page.waitForSelector('#buildPanel[data-state="done"]')
    expect(fs.readdirSync(drive).sort()).to.deep.equal(fs.readdirSync(built()).filter((file) => file !== 'config').sort()) // no empty folders
    expect(pageErrors).to.deep.equal([])
  })

  it('builds the other tools', async () => {
    const run = async (link, button, confirm) => {
      await reload()
      await page.evaluate((id) => document.querySelector(id).click(), link)
      await page.click(button)
      if (confirm) await page.click(confirm)
      await page.waitForSelector('#buildPanel[data-state="drives"], #buildPanel[data-state="failed"]', { timeout: 60000 })
      expect(await page.evaluate(() => document.querySelector('#buildPanel').dataset.state), link).to.equal('drives')
      expect(fs.existsSync(built(LAUNCHER_NAME)), link).to.equal(true)
    }
    await run('#fullrestoreBtn', '#compileRestore button', '.compileRestore .btn-success')
    await run('.aio-menu [ng-click="autorestore(\'usbmods\')"]', '#compileUsbMods')
    expect(fs.readFileSync(built('autorun.conf'), 'utf8')).to.include('RUN_AA=0')
    await run('.aio-menu [ng-click="autorestore(\'autorun\')"]', '#compileAutorun', '.confirmAutorunCompile .btn-primary')
    expect(pageErrors).to.deep.equal([])
  })

  it('wraps tweaks not tested on v74 so tweaks.sh skips them there', async () => {
    await compile(['#IN6', '#IN24', '#wifi', '#sshbringback']) // Improved list loop, Castscreen-receiver, WiFi, SSH

    const script = fs.readFileSync(built('tweaks.sh'), 'utf8')
    const tweak = (name) => fs.readFileSync(path.join(tweaks, name), 'utf8').replace(/\r\n/g, '\n')
    expect(script).to.include(`if install_allowed "CASTSCREEN-RECEIVER"\nthen\n\n${tweak('24_castscreen-i.txt')}\nfi\n`)
    expect(script).to.include(`if install_allowed "ENABLE WIFI"\nthen\n\n${tweak('00_wifi.txt')}\nfi\n`)
    expect(script).to.include(`if install_allowed "SSH_BRINGBACK"\nthen\n\n${tweak('00_sshbringback.txt')}\nfi\n`)
    // List loop has been tested on v74 so it is not wrapped
    expect(script).to.include(tweak('06_listloop-i.txt'))
    expect(script.match(/install_allowed "/g)).to.have.lengthOf(3)
    expect(pageErrors).to.deep.equal([])
  })

  it('writes each tweak once when no blank album art has been chosen', async () => {
    fs.rmSync(path.join(tmp, 'userData', 'background', 'no_artwork_icon.png'), { force: true })
    await compile(['#IN16']) // Change Blank Album Art Frame

    const script = fs.readFileSync(built('tweaks.sh'), 'utf8')
    const tweak = fs.readFileSync(path.join(tweaks, '16_blnkframe-i.txt'), 'utf8').replace(/\r\n/g, '\n')
    expect(script.split(tweak)).to.have.lengthOf(2)
    expect(fs.existsSync(built('config', 'blank-album-art-frame', 'jci', 'gui', 'common', 'images', 'no_artwork_icon.png')), 'default blank album art').to.equal(true)
    expect(pageErrors).to.deep.equal([])
  })

  it('opens the image joiner', async () => {
    const errors = []
    const [joiner] = await Promise.all([
      app.waitForEvent('window'),
      page.evaluate("ipc.send('open-joiner-window')")
    ])
    joiner.on('pageerror', (e) => errors.push(e.message))
    await joiner.waitForSelector('ng-view :visible')
    expect(errors).to.deep.equal([])
    await joiner.close()
  })

  it('applies a color scheme from the bundled color-schemes pack', async () => {
    await compile(['#colors', '#color1']) // Blue
    const blue = built('config', 'color-schemes', 'Blue')
    expect(fs.existsSync(path.join(blue, 'jci', 'gui')), 'unzipped Blue/jci.zip').to.equal(true)
    expect(fs.existsSync(path.join(blue, '_skin_jci_bluedemo.zip')), 'Blue navigation skin').to.equal(true)
    expect(pageErrors).to.deep.equal([])
  })
})
