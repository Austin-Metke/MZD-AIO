'use strict'

// A pretend car for the scripts on the USB drive: the folders, the two startup
// files and the few programs they need. The scripts are the real ones, of AIO
// and of the Wireless Android Auto Mod. No Mazda software is involved, so it
// shows who changes which file in which order, not what the screen does.
// Linux only, the scripts need GNU or busybox tools.
const { spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { addLauncher, LAUNCHER_NAME } = require('../../app/lib/launcher')
const { addMod } = require('../../app/lib/android-auto')

const repo = path.join(__dirname, '..', '..')
const tweaks = path.join(repo, 'app', 'files', 'tweaks')
const release = path.join(repo, 'android-auto-mod')

const LIST2 = 'jci/gui/common/controls/List2/js/List2Ctrl.js'
const SYSAPP = 'jci/gui/apps/system/js/systemApp.js'
// Mazda ships both startup files like this
const STOCK_STARTUP = '#!/bin/sh\n\n'
const STARTUP = ['jci/scripts/stage_gap2.sh', 'jci/scripts/stage_2.sh']

// The scripts of AIO use fixed paths, point them to the pretend car
const inside = (script, root) => script.replace(/(^|[^A-Za-z0-9_.}/])\/(jci|tmp|sys|etc|usr|mnt)(?=\/)/gm, `$1${root}/$2`)
  .replace(/\/bin\/fsync/g, 'true')
const part = (name) => fs.readFileSync(path.join(tweaks, name), 'utf8').replace(/\r\n/g, '\n')

class Car {
  constructor (version = '74.00.324A') {
    this.root = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-car-'))
    this.usb = path.join(this.root, 'tmp/mnt/sdb1')
    this.log = path.join(this.root, 'dialogs')
    for (const dir of ['tmp/mnt/sdb1', 'tmp/mnt/data_persist/log/dumps', 'tmp/mnt/resources', 'jci/scripts', 'jci/tools', 'jci/sm', 'jci/opera/opera_dir/userjs', 'jci/opera/opera_home', 'etc', 'proc', 'sys/class/gpio/Watchdog Disable', 'bin']) fs.mkdirSync(path.join(this.root, dir), { recursive: true })
    const [, number, patch] = /^([\d.]+)(\w*)$/.exec(version)
    this.write('jci/version.ini', `JCI_SW_VER="MAZ_CMU-150_${number}"\nJCI_SW_VER_PATCH="${patch}"\nJCI_SW_FLAVOR=""\n`)
    for (const file of STARTUP) this.write(file, STOCK_STARTUP)
    for (const file of [LIST2, SYSAPP, 'jci/gui/common/js/Common.js']) this.write(file, fs.readFileSync(path.join(tweaks, 'config_org/v70', path.basename(file) + '.org')))
    this.write('jci/sm/sm.conf', '')
    this.write('etc/profile', 'x\n')
    this.write('jci/opera/opera_home/opera.ini', '')
    this.write('proc/mounts', `/dev/sdb1 ${'/tmp/mnt/sdb1'} vfat rw 0 0\n`)
    this.write('proc/uptime', '300.00 1.00\n')
    this.write('sys/class/gpio/Watchdog Disable/value', '0\n')
    // The dialog takes its answers from a list and notes every question.
    // --info only shows a message.
    this.program('jci/tools/jci-dialog', `
for a in "$@"; do case "$a" in --text=*) text=\${a#--text=} ;; --ok-label=*) ok=\${a#--ok-label=} ;; esac; done
printf '%s\\n' "$*" | grep -q -- '--info' && { printf 'info: %s\\n' "$text" >> "${this.log}"; exit 0; }
read -r answer < "${this.root}/answers" || answer=none
sed -i 1d "${this.root}/answers"
printf 'ask: %s [%s] -> %s\\n' "$text" "$ok" "$answer" >> "${this.log}"
[ "$answer" = none ] && exit 255
[ "$answer" = "$ok" ]`)
    for (const script of ['show_version.sh', 'set_speed_restriction_config.sh', 'set_lvds_speed_restriction_config.sh']) this.program(`jci/scripts/${script}`, 'exit 0')
    // busybox of the car: timeout -s KILL -t SECONDS PROGRAM
    this.program('bin/timeout', 'shift 4; exec "$@"')
    // Long enough for a message to be noted before the script closes it
    for (const name of ['sleep', 'usleep']) this.program(`bin/${name}`, `exec ${fs.existsSync('/bin/sleep') ? '/bin/sleep' : '/usr/bin/sleep'} 0.1`)
    fs.mkdirSync(path.join(this.root, 'dev'))
    fs.symlinkSync('/dev/urandom', path.join(this.root, 'dev/urandom'))
    for (const name of ['sync', 'hwclock', 'dmesg', 'pkill', 'killall']) this.program(`bin/${name}`, 'exit 0')
    this.program('bin/mount', `echo "$*" >> "${this.root}/mounts.log"`)
    this.program('bin/reboot', `echo reboot >> "${this.log}"`)
    this.program('bin/df', 'printf "rootfs 1 1 1 50%% /\\ndata_persist 1 1 1 50%% /d\\nresources 1 1 1 50%% /r\\n"')
  }

  write (file, text) {
    fs.mkdirSync(path.dirname(path.join(this.root, file)), { recursive: true })
    fs.writeFileSync(path.join(this.root, file), text)
  }

  program (file, script) {
    this.write(file, `#!/bin/sh\n${script}\n`)
    fs.chmodSync(path.join(this.root, file), 0o755)
  }

  read (file) { return fs.readFileSync(path.join(this.root, file), 'utf8') }
  exists (file) { return fs.existsSync(path.join(this.root, file)) }

  /** What the app puts on the drive. tweaks: names of tweak files, mod: settings of the mod */
  async build ({ tweaks: names, mod, restore }) {
    for (const file of ['tweaks.sh', 'aio-android-auto.txt', 'aio-tweaks.started']) fs.rmSync(path.join(this.usb, file), { force: true })
    if (names || restore) {
      const variables = 'KEEPBKUPS=0\nTESTBKUPS=0\nSKIPCONFIRM=0\nALLOW_UNTESTED=0\nAPPS2RESOURCES=0\nDEL_BAKUPS=0\n'
      const script = [part('00_intro.txt'), variables, part('00_v74.txt'), part('00_start.txt'), ...(restore ? [part('00___fullRestore.sh')] : [...names.map(part), part('00_end.txt')])].join('\n')
      fs.writeFileSync(path.join(this.usb, 'tweaks.sh'), inside(script, this.root))
    }
    // On a real drive the app replaces the files of an earlier build
    if (mod) {
      const next = fs.mkdtempSync(path.join(this.root, 'build-'))
      await addMod(release, next, mod)
      for (const file of fs.readdirSync(next)) fs.copyFileSync(path.join(next, file), path.join(this.usb, file))
    }
    await addLauncher(this.usb, path.join(tweaks, 'aio-start.sh'))
  }

  /** Plug the drive in and give these answers. Returns the questions and messages. */
  plugIn (...answers) {
    fs.writeFileSync(path.join(this.root, 'answers'), answers.map((answer) => answer + '\n').join(''))
    fs.rmSync(this.log, { force: true })
    const env = {
      PATH: `${this.root}/bin:${process.env.PATH}`,
      HOME: '/root',
      AIO_ROOT: this.root,
      AIO_DIALOG: `${this.root}/jci/tools/jci-dialog`,
      AIO_GUARD: `${this.root}/tmp/aio-start.guard`,
      AIO_AUTORUN: `${this.root}/tmp/mnt/data_persist/dev/bin/autorun`,
      AIO_WAIT: '6',
      WAA_ROOT: this.root,
      WAA_TEST_MODE: '1',
      WAA_TEST_USBWIFI_FLOW: '1',
      WAA_MENU_SECS: '0',
      WAA_FREE_KB: '100000'
    }
    // Like the scanner: the file name ends up in a shell command
    const result = spawnSync('sh', ['-c', `echo checking ${LAUNCHER_NAME}`], { encoding: 'utf8', env, timeout: 60000 })
    this.scanner = result.stdout
    return fs.existsSync(this.log) ? this.read('dialogs') : ''
  }

  /** 'stock', 'mod' or 'other' for the two startup files */
  startup () {
    const now = STARTUP.map((file) => this.read(file))
    if (now.every((text) => text === STOCK_STARTUP)) return 'stock'
    return now.every((text) => text.includes('# Wireless Android Auto Mod')) ? 'mod' : 'other'
  }

  setting (name) {
    return new RegExp(`^${name} = (\\S+)`, 'm').exec(this.read('tmp/mnt/data_persist/waa/payload/settings.txt'))[1]
  }

  remove () { fs.rmSync(this.root, { recursive: true, force: true }) }
}

module.exports = { Car, LIST2, SYSAPP, STOCK_STARTUP, release }
