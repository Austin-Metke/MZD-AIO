'use strict'

// Runs the v74 in-place patches (00_v74.txt) in a real shell. The repo has no
// v74 firmware files, so the stock v70 files stand in for them: they contain
// the same code the patches look for, and the modified v70 files AIO ships show
// what the result has to do. Set AIO_TEST_SHELL to use another shell, e.g.
// AIO_TEST_SHELL="busybox sh" which is what the CMU has.
const { expect } = require('chai')
const { spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const vm = require('vm')

const tweaks = path.join(__dirname, '..', '..', 'app', 'files', 'tweaks')
const stock = path.join(tweaks, 'config_org', 'v70')
const SYSAPP = 'gui/apps/system/js/systemApp.js'
const MAINMENU = 'gui/apps/system/controls/MainMenu/js/MainMenuCtrl.js'
const LIST2 = 'gui/common/controls/List2/js/List2Ctrl.js'
const STATUSBAR = 'gui/common/controls/StatusBar/js/StatusBarCtrl.js'
const UTILITY = 'gui/framework/js/Utility.js'
const shell = (process.env.AIO_TEST_SHELL || 'bash').split(' ')

// The scripts need GNU or busybox tools, macOS has neither
const describePosix = process.platform === 'linux' ? describe : describe.skip
describePosix('(unit) v74 in-place patches', () => {
  let tmp, jci

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-v74-'))
    jci = path.join(tmp, 'jci')
    fs.mkdirSync(path.join(tmp, 'tmp'))
    for (const file of [SYSAPP, MAINMENU, LIST2, STATUSBAR, UTILITY]) {
      fs.mkdirSync(path.dirname(path.join(jci, file)), { recursive: true })
      fs.copyFileSync(path.join(stock, path.basename(file) + '.org'), path.join(jci, file))
    }
  })
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

  const read = (file) => fs.readFileSync(path.join(jci, file), 'utf8')
  const org = (file) => fs.readFileSync(path.join(stock, path.basename(file) + '.org'), 'utf8')

  // Run commands with the functions loaded and /jci & /tmp redirected
  function run (commands) {
    const functions = fs.readFileSync(path.join(tweaks, '00_v74.txt'), 'utf8').replace(/\r\n/g, '\n')
      .replace(/=\/(jci|tmp)\//g, `=${tmp}/$1/`)
    const script = path.join(tmp, 'test.sh')
    fs.writeFileSync(script, `
CMU_SW_VER=74.00.324A
log_message() { echo "LOG $*"; }
show_message() { echo "SHOW $*"; }
backup_org() { [ -e "$1.org" ] || cp "$1" "$1.org"; }
restore_org() { [ -s "$1.org" ] && cp "$1.org" "$1"; }
${functions}
${commands}
`)
    const result = spawnSync(shell[0], [...shell.slice(1), script], { encoding: 'utf8' })
    expect(result.stderr).to.equal('')
    return result
  }
  const syntaxOk = (file) => new vm.Script(read(file))

  // systemApp.js run far enough to build its lists
  function systemApp (source) {
    const log = new Proxy({}, { get: () => () => {} })
    const framework = { registerAppLoaded () {}, getSharedData: () => 'New', sendEventToMmui () {}, localize: { REGIONS: {}, getRegion: () => 'Region_NorthAmerica' } }
    const context = { log, framework, console }
    vm.runInNewContext(source, context)
    // eslint-disable-next-line new-cap
    const self = Object.create(context.systemApp.prototype)
    self._initEntertainmentDataList()
    return self
  }
  const sources = (self) => self._masterEntertainmentDataList.items.map((item) => item.text1Id)

  const positions = { UsbAudioAPos: 1, UsbAudioBPos: 2, AuxInPos: 3, BluetoothPos: 4, aaAudioPos: 5, cpAudioPos: 6, FmRadioPos: 7, AmRadioPos: 8, SdarsRadioPos: 9, xmRadioPos: 10, DabRadioPos: 11, AhaRadioPos: 12, PandoraPos: 13, StitcherItemPos: 14, CdPlayerPos: 15, DVDItemPos: 16, TVItemPos: 17 }
  function writePositions () {
    const file = path.join(tmp, 'systemApp.js.audio')
    fs.writeFileSync(file, Object.keys(positions).map((name) => `var ${name} = ${positions[name]};\n`).join(''))
    return file
  }

  it('adds the AIO apps to both application lists and keeps the stock entries', () => {
    expect(run('v74_apps_install; echo "exit $?"').stdout).to.include('exit 0')
    syntaxOk(SYSAPP)
    const lists = [...read(SYSAPP).replace(/\/\*AIO.*?\*\//g, '').matchAll(/"Applications" *: (\[.*?\])/g)].map((m) => JSON.parse(m[1]))
    expect(lists).to.have.lengthOf(2)
    for (const list of lists) {
      expect(list.slice(0, 5)).to.deep.equal(['xmdata', 'hdtrafficimage', 'idm', 'ecoenergy', 'driverid'])
      expect(list).to.include.members(['carplay', 'androidauto', '_speedometer', '_videoplayer', 'app.casdkapps'])
    }
  })

  it('shortens the disclaimer and restores it exactly', () => {
    expect(run('v74_disclaimer_install; echo "exit $?"').stdout).to.include('exit 0')
    syntaxOk(SYSAPP)
    expect(read(SYSAPP)).to.not.match(/remaining = 3500/)
    expect(read(SYSAPP).match(/remaining = 500;/g)).to.have.lengthOf(2)
    run('v74_disclaimer_remove')
    expect(read(SYSAPP)).to.equal(org(SYSAPP))
  })

  it('orders the audio sources like the patched v70 file does', () => {
    expect(run(`v74_audio_install "${writePositions()}"; echo "exit $?"`).stdout).to.include('exit 0')
    const patched = systemApp(read(SYSAPP))
    const v70 = systemApp(fs.readFileSync(writePositions(), 'utf8') + fs.readFileSync(path.join(tweaks, 'config/audio_order_AND_no_More_Disclaimer/only_change_audio_order/jci/gui/apps/system/js/systemApp.70.js'), 'utf8'))
    expect(sources(patched)).to.deep.equal(sources(v70))
    expect(sources(patched)).to.not.deep.equal(sources(systemApp(org(SYSAPP))))
    expect(patched._masterEntertainmentDataList.items[patched._USB1EntIndex].text1Id).to.equal('UsbAudioA')
    expect(patched._masterEntertainmentDataList.items[patched._USB2EntIndex].text1Id).to.equal('UsbAudioB')
  })

  it('combines the systemApp.js patches and removes them one at a time', () => {
    const file = writePositions()
    run(`v74_disclaimer_install; v74_audio_install "${file}"; v74_apps_install`)
    // Installing again changes nothing
    const all = read(SYSAPP)
    run(`v74_disclaimer_install; v74_audio_install "${file}"; v74_apps_install`)
    expect(read(SYSAPP)).to.equal(all)
    run('v74_remove_lines $SYSAPP_JS audio; v74_disclaimer_remove')
    expect(read(SYSAPP)).to.include('app.casdkapps').and.to.not.match(/AIO-V74:(audio|disclaimer)/)
    syntaxOk(SYSAPP)
  })

  it('restores systemApp.js when an older AIO replaced it with the v70 copy', () => {
    fs.copyFileSync(path.join(jci, SYSAPP), path.join(jci, SYSAPP + '.org'))
    fs.copyFileSync(path.join(tweaks, 'config/jci/gui/apps/system/js/systemApp.70.js'), path.join(jci, SYSAPP))
    run('v74_disclaimer_install')
    expect(read(SYSAPP).replace(/500; \/\*AIO-V74:disclaimer\*\//g, '3500;')).to.equal(org(SYSAPP))
  })

  it('refuses a v70 copy of systemApp.js that has no backup', () => {
    fs.copyFileSync(path.join(tweaks, 'config/jci/gui/apps/system/js/systemApp.70.js'), path.join(jci, SYSAPP))
    const before = read(SYSAPP)
    expect(run('v74_disclaimer_install; echo "exit $?"').stdout).to.include('exit 1')
    expect(read(SYSAPP)).to.equal(before)
  })

  // The loop tweaks end up with the same code as the v70 files AIO ships
  const code = (source) => source.replace(/\/\*[^]*?\*\/|\/\/.*$/gm, '').replace(/[\s{}]+/g, '').replace(/"consumed"/g, "'consumed'")
  // braces are dropped above, and v70's nested ifs are one condition here
  const flat = (source) => code(source).replace(/if\(this\._getFocussedIndex\(\)==currentFocussedIndex\)if\(this\.dataList&&this\.dataList\.items\)/g, 'if(this._getFocussedIndex()==currentFocussedIndex&&this.dataList&&this.dataList.items)')

  it('loops the main menu and restores it exactly', () => {
    expect(run('v74_mainloop_install; echo "exit $?"').stdout).to.include('exit 0')
    expect(code(read(MAINMENU))).to.equal(code(fs.readFileSync(path.join(tweaks, 'config/main-menu-loop/jci', MAINMENU), 'utf8')))
    run('v74_mainloop_remove')
    expect(read(MAINMENU)).to.equal(org(MAINMENU))
  })

  it('loops lists and restores the control exactly', () => {
    expect(run('v74_listloop_install; echo "exit $?"').stdout).to.include('exit 0')
    syntaxOk(LIST2)
    expect(flat(read(LIST2))).to.equal(flat(fs.readFileSync(path.join(tweaks, 'config/list-loop/jci', LIST2), 'utf8')))
    run('v74_remove_lines $LIST2_JS listloop')
    expect(read(LIST2)).to.equal(org(LIST2))
  })

  for (const [format, expected] of [[2, '03/09'], [1, '09. 03.'], [0, 'March 9']]) {
    it(`shows the date in the status bar as ${expected}`, () => {
      expect(run(`v74_date_install ${format}; echo "exit $?"`).stdout).to.include('exit 0')
      syntaxOk(STATUSBAR)
      syntaxOk(UTILITY)
      const line = read(UTILITY).split('\n').find((l) => l.includes('AIO-V74:date'))
      const context = {
        Utility: function () {},
        framework: { localize: { getLocStr: (app, id, map) => id === 'DateFormat' ? `${map.month} ${map.day}` : id } }
      }
      context.Utility.prototype._localeMonthNames = ['January', 'February', 'March']
      vm.runInNewContext(line, context)
      expect(new context.Utility().formatDateCustom(new Date(2026, 2, 9))).to.equal(expected)
      run('v74_date_remove')
      expect(read(STATUSBAR)).to.equal(org(STATUSBAR))
      expect(read(UTILITY).trimEnd()).to.equal(org(UTILITY).trimEnd()) // awk ends the last line
    })
  }

  it('leaves every file alone when the firmware code is not what it expects', () => {
    for (const file of [SYSAPP, MAINMENU, LIST2, STATUSBAR, UTILITY]) {
      fs.writeFileSync(path.join(jci, file), '// A future firmware\nframework.registerAppLoaded("system", null, true);\n')
    }
    const { stdout } = run(`for f in v74_apps_install v74_disclaimer_install "v74_audio_install ${writePositions()}" v74_mainloop_install v74_listloop_install "v74_date_install 2"; do $f; echo "exit $?"; done`)
    expect(stdout.match(/exit 1/g)).to.have.lengthOf(6)
    for (const file of [SYSAPP, MAINMENU, LIST2, STATUSBAR, UTILITY]) {
      expect(read(file)).to.equal('// A future firmware\nframework.registerAppLoaded("system", null, true);\n')
    }
  })

  it('removes the date from Utility.js again when StatusBarCtrl.js does not match', () => {
    fs.writeFileSync(path.join(jci, STATUSBAR), '// different\n')
    expect(run('v74_date_install 2; echo "exit $?"').stdout).to.include('exit 1')
    expect(read(UTILITY).trimEnd()).to.equal(org(UTILITY).trimEnd()) // awk ends the last line
  })

  // TouchTune only accepts a Common.js that is exactly the stock file or its own
  it('changes Common.js for touch while driving exactly like TouchTune', () => {
    const file = path.join(jci, 'gui/common/js/Common.js')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.mkdirSync(path.join(jci, 'scripts'))
    for (const setter of ['set_speed_restriction_config.sh', 'set_lvds_speed_restriction_config.sh']) {
      fs.writeFileSync(path.join(jci, 'scripts', setter), '#!/bin/sh\n', { mode: 0o755 })
    }
    const stockFile = fs.readFileSync(path.join(stock, 'Common.js.org'), 'utf8')
    const line = '        "Global.AtSpeed" : this._AtSpeedMsgHandler.bind(this),\n'
    const touchTune = stockFile.replace(line, '        // MZD_TOUCH_WHILE_DRIVING "Global.AtSpeed" : this._AtSpeedMsgHandler.bind(this),\n')
    expect(touchTune).to.not.equal(stockFile)
    const tweak = (name) => run(`COMPAT_GROUP=8; KEEP_SPEED_RESTRICT=0; ENABLE_DVD=0\n${fs.readFileSync(path.join(tweaks, name), 'utf8').replace(/([^\w}/.]|^)\/jci\//gm, `$1${jci}/`)}`)
    fs.writeFileSync(file, stockFile)
    tweak('01_touchscreen-i.txt')
    expect(fs.readFileSync(file, 'utf8')).to.equal(touchTune)
    tweak('01_touchscreen-i.txt') // also what happens on a car that has TouchTune
    expect(fs.readFileSync(file, 'utf8')).to.equal(touchTune)
    tweak('01_touchscreen-u.txt')
    expect(fs.readFileSync(file, 'utf8')).to.equal(stockFile)
    // The way AIO wrote it before
    fs.writeFileSync(file, stockFile.replace(' "Global.AtSpeed', ' //"Global.AtSpeed'))
    tweak('01_touchscreen-i.txt')
    tweak('01_touchscreen-u.txt')
    expect(fs.readFileSync(file, 'utf8')).to.equal(stockFile)
  })

  // The tweak scripts themselves, as they end up in tweaks.sh
  function runTweaks (files, group = 8) {
    const fallback = (dir) => path.join(tweaks, dir)
    const load = (file) => fs.readFileSync(path.join(tweaks, file), 'utf8').replace(/\r\n/g, '\n').replace(/(^|[^\w}/.])\/jci\//gm, `$1${jci}/`)
      // the app writes this file when it builds the tweaks
      .replace(/\$\{MYDIR\}\/config\/audio_order_AND_no_More_Disclaimer\/systemApp\.js\.audio/g, writePositions())
    for (const file of ['gui/common/controls/Sbn/css/SbnCtrl.css', 'gui/common/controls/StatusBar/css/StatusBarCtrl.css']) {
      fs.mkdirSync(path.dirname(path.join(jci, file)), { recursive: true })
      if (!fs.existsSync(path.join(jci, file))) fs.copyFileSync(path.join(stock, path.basename(file) + '.org'), path.join(jci, file))
    }
    for (const dir of ['gui/common/controls/StatusBar/images', 'gui/common/images/icons']) fs.mkdirSync(path.join(jci, dir), { recursive: true })
    for (const dir of ['config', 'config_org']) if (!fs.existsSync(path.join(tmp, dir))) fs.symlinkSync(fallback(dir), path.join(tmp, dir))
    const start = load('00_start.txt')
    const css = start.slice(start.indexOf('remove_aio_css()'), start.indexOf('remove_aio_js()'))
    return run(`
COMPAT_GROUP=${group}; MYDIR=${tmp}; TESTBKUPS=0; DATE_FORMAT=2
sleep() { :; }
killall() { :; }
${css}
${files.map(load).join('\n')}`)
  }
  const names = ['02_disclaimer', '09_audioorder', '05_mainloop', '06_listloop']
  const systemFiles = [SYSAPP, MAINMENU, LIST2, STATUSBAR, UTILITY]

  it('installs through the tweak scripts without replacing any system file', () => {
    const { stdout } = runTweaks([...names.map((n) => n + '-i.txt'), '20_date-iv3.3.txt', '00_59patch.txt'])
    expect(stdout).to.not.match(/DOES NOT MATCH|!!!/)
    for (const [file, tags] of [[SYSAPP, ['disclaimer', 'audio', 'apps']], [MAINMENU, ['mainloop']], [LIST2, ['listloop']], [STATUSBAR, ['date']], [UTILITY, ['date']]]) {
      for (const tag of tags) expect(read(file)).to.include('AIO-V74:' + tag)
      syntaxOk(file)
    }
  })
  for (const uninstall of [[...names.map((n) => n + '-u.txt'), '20_date-u.txt'], [...names.map((n) => n + '-u.txt'), '20_date2status-u.txt']]) {
    it(`uninstalls through the tweak scripts without backups (${uninstall[4]})`, () => {
      runTweaks([...names.map((n) => n + '-i.txt'), '20_date-iv3.3.txt'])
      for (const file of systemFiles) fs.rmSync(path.join(jci, file + '.org'))
      runTweaks(uninstall)
      for (const file of systemFiles) expect(read(file).trimEnd()).to.equal(org(file).trimEnd())
    })
  }
  it('replaces the v70 copies an older AIO left on v74', () => {
    for (const file of systemFiles) fs.copyFileSync(path.join(jci, file), path.join(jci, file + '.org'))
    // this is what happened on v74 before the in-place patches
    runTweaks([...names.map((n) => n + '-i.txt'), '20_date-iv3.3.txt'], 6)
    runTweaks([...names.map((n) => n + '-i.txt'), '20_date-iv3.3.txt'])
    runTweaks([...names.map((n) => n + '-u.txt'), '20_date-u.txt'])
    for (const file of systemFiles) expect(read(file).trimEnd()).to.equal(org(file).trimEnd())
  })
  it('removes every patch in a full restore', () => {
    runTweaks([...names.map((n) => n + '-i.txt'), '20_date-iv3.3.txt', '00_59patch.txt'])
    run('v74_remove_all')
    for (const file of systemFiles) expect(read(file).trimEnd()).to.equal(org(file).trimEnd())
  })
})
