'use strict'

// The tweaks and the Wireless Android Auto Mod on one drive, in a pretend car
const { expect } = require('chai')
const { Car, LIST2, SYSAPP, STOCK_STARTUP } = require('../helpers/car')

const describeLinux = process.platform === 'linux' ? describe : describe.skip
const TWEAKS = ['06_listloop-i.txt', '02_disclaimer-i.txt']
const LOCK = 'tmp/waa-step5c.lock'

describeLinux('(unit) tweaks and Android Auto mod on one drive', function () {
  this.timeout(60000)
  let car
  beforeEach(() => { car = new Car() })
  afterEach(() => car.remove())

  const tweaked = () => car.read(LIST2).includes('AIO-V74:listloop') && car.read(SYSAPP).includes('AIO-V74:disclaimer')
  const questions = (log) => log.split('\n').filter((line) => line.startsWith('ask: ')).map((line) => line.slice(5, 45).trim())

  it('installs the mod alone, changes its settings and removes it', async () => {
    await car.build({ mod: { touch: 'parked' } })
    const log = car.plugIn('INSTALL')
    expect(log).to.include('info: Installed.')
    expect(questions(log), 'only the question of the mod').to.have.lengthOf(1)
    expect(car.scanner).to.equal('checking .up\n')
    expect(car.startup()).to.equal('mod')
    expect(car.setting('touch')).to.equal('parked')

    await car.build({ mod: { touch: 'off', video_fps: '60' } })
    expect(car.plugIn('INSTALL')).to.include('info: Installed.')
    expect([car.setting('touch'), car.setting('video_fps')]).to.deep.equal(['off', '60'])

    expect(car.plugIn('OTHER', 'UNINSTALL')).to.include('info: Removed.')
    expect(car.startup()).to.equal('stock')
    expect(car.exists('tmp/mnt/data_persist/waa')).to.equal(false)
  })

  it('installs the tweaks first, then the mod after the restart', async () => {
    await car.build({ tweaks: TWEAKS, mod: {} })
    let log = car.plugIn('INSTALL')
    expect(log).to.include('reboot')
    expect(log).to.not.include('Install Wireless Android Auto')
    expect([tweaked(), car.startup()]).to.deep.equal([true, 'stock'])

    // The drive is still plugged in and the car asks for the other half
    log = car.plugIn('OPEN', 'INSTALL')
    expect(log).to.match(/^ask: OPEN WIRELESS ANDROID AUTO\?/)
    expect(log).to.not.include('reboot')
    expect([tweaked(), car.startup()]).to.deep.equal([true, 'mod'])
  })

  it('installs the mod first, then the tweaks', async () => {
    await car.build({ tweaks: TWEAKS, mod: {} })
    expect(car.plugIn('OTHER', 'OPEN', 'INSTALL')).to.include('info: Installed.')
    expect([tweaked(), car.startup()]).to.deep.equal([false, 'mod'])
    const settings = car.setting('touch')
    expect(car.plugIn('INSTALL')).to.include('reboot')
    expect([tweaked(), car.startup(), car.setting('touch')]).to.deep.equal([true, 'mod', settings])
  })

  it('removes the mod and keeps the tweaks', async () => {
    await car.build({ tweaks: TWEAKS, mod: {} })
    car.plugIn('INSTALL')
    car.plugIn('OPEN', 'INSTALL')
    expect(car.plugIn('OPEN', 'OTHER', 'UNINSTALL')).to.include('info: Removed.')
    expect([tweaked(), car.startup()]).to.deep.equal([true, 'stock'])
  })

  it('removes the tweaks and keeps the mod', async () => {
    const stock = [LIST2, SYSAPP].map((file) => car.read(file))
    await car.build({ tweaks: TWEAKS, mod: {} })
    car.plugIn('INSTALL')
    car.plugIn('OPEN', 'INSTALL')
    await car.build({ tweaks: ['06_listloop-u.txt', '02_disclaimer-u.txt'] })
    expect(car.plugIn('INSTALL')).to.include('reboot')
    expect([LIST2, SYSAPP].map((file, i) => car.read(file) === stock[i])).to.deep.equal([true, true])
    expect(car.startup()).to.equal('mod')
  })

  it('asks before "Remove all tweaks" also removes the mod', async () => {
    await car.build({ tweaks: TWEAKS, mod: {} })
    car.plugIn('INSTALL')
    car.plugIn('OPEN', 'INSTALL')
    await car.build({ restore: true })
    let log = car.plugIn('INSTALL', 'KEEP')
    expect(log).to.include('ask: WIRELESS ANDROID AUTO IS ALSO INSTALLED')
    expect([tweaked(), car.startup()]).to.deep.equal([false, 'mod'])
    log = car.plugIn('INSTALL', 'REMOVE')
    expect(log).to.not.include('WAS NOT REMOVED')
    expect(log).to.include('reboot')
    expect(car.startup()).to.equal('stock')
    expect(car.exists('tmp/mnt/data_persist/waa')).to.equal(false)
    // Nothing to ask about once it is gone
    expect(car.plugIn('INSTALL')).to.not.include('ALSO INSTALLED')
  })

  it('does not install the mod on other firmware or over an unknown startup file', async () => {
    const old = new Car('70.00.100A')
    try {
      await old.build({ mod: {} })
      expect(old.plugIn('INSTALL')).to.include('needs firmware 74.00.324A')
      expect(old.startup()).to.equal('stock')
    } finally { old.remove() }

    car.write('jci/scripts/stage_2.sh', STOCK_STARTUP + 'something else\n')
    await car.build({ mod: {} })
    expect(car.plugIn('INSTALL')).to.not.include('Installed.')
    expect(car.read('jci/scripts/stage_2.sh')).to.include('something else')
  })

  it('changes nothing when the drive has a damaged file', async () => {
    await car.build({ mod: {} })
    car.write('tmp/mnt/sdb1/boot.sh', 'damaged')
    expect(car.plugIn('INSTALL')).to.include('integrity check failed')
    expect(car.startup()).to.equal('stock')
  })

  it('does nothing without an answer', async () => {
    await car.build({ tweaks: TWEAKS, mod: {} })
    for (const [count, ...answers] of [[1], [2, 'OTHER'], [2, 'OTHER', 'CANCEL']]) {
      const log = car.plugIn(...answers)
      expect(questions(log), 'no second question after a failed dialog').to.have.lengthOf(count)
      expect(log).to.not.include('reboot')
      expect([tweaked(), car.startup()]).to.deep.equal([false, 'stock'])
    }
  })

  it('does not restart the car while Android Auto is running', async () => {
    await car.build({ tweaks: TWEAKS, mod: {} })
    // Started by the mod in the car. It does not stop in the time given.
    car.write('tmp/waa-usb/RESIDENT', '')
    car.write(LOCK + '/pid', '1')
    const log = car.plugIn('INSTALL')
    expect(log).to.include('ANDROID AUTO DID NOT STOP')
    expect(log).to.not.include('reboot')
    expect(tweaked()).to.equal(false)
  })

  it('gives the drive back to the mod after RUN ONCE', async () => {
    await car.build({ tweaks: TWEAKS, mod: {} })
    car.write('tmp/waa-usb/WAA-STEP5C-RUN-1/log.txt', 'result')
    const log = car.plugIn('DONE')
    expect(questions(log)[0]).to.include('Saved 1 USB Wi-Fi result')
    expect(car.read('tmp/mnt/sdb1/WAA-STEP5C-RUN-1/log.txt')).to.equal('result')
    expect(log).to.not.include('TWEAKS')
  })
})
