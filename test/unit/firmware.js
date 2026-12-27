'use strict'

const { expect } = require('chai')
const fs = require('fs')
const path = require('path')
const { FIRMWARES, fromVersion, tweakStatus, tweakWarning, UNTESTED_ON_74 } = require('../../app/lib/firmware')

const group = (version) => (fromVersion(version) || { group: 0 }).group

describe('(unit) firmware', () => {
  it('recognises versions the way the car writes them', () => {
    expect(['55.00.753A-NA', '56.00.513C-EU', '58.00.250A-NA', '59.00.331A-EU', '59.00.443C-ADR', '59.00.502A-NA', '70.00.100A', '70.00.352A-NA', '70.00.367A', '74.00.324A', '74.00.331', '74.00.333 4A N'].map(group))
      .to.deep.equal([1, 1, 2, 3, 4, 5, 6, 6, 7, 8, 8, 8])
    expect(['', null, 'abc', '31.00.100', '74.01.100'].map(group)).to.deep.equal([0, 0, 0, 0, 0])
  })

  it('agrees with the groups tweaks.sh detects', () => {
    const start = fs.readFileSync(path.join(__dirname, '../../app/files/tweaks/00_start.txt'), 'utf8')
    for (const firmware of FIRMWARES) expect(start).to.match(new RegExp(`echo ${firmware.group} && return`))
  })

  it('marks exactly the tweaks the build script guards as untested on v74', () => {
    const build = fs.readFileSync(path.join(__dirname, '../../app/assets/js/build-tweaks.js'), 'utf8')
    expect(build.match(/addUntestedOnV74\('/g)).to.have.lengthOf(UNTESTED_ON_74.length)
  })

  it('knows which tweaks a firmware skips', () => {
    const v74 = fromVersion('74.00.324A')
    const v70 = fromVersion('70.00.100A')
    expect([6, 9, 24, 26, 10, 'wifi'].map((id) => tweakStatus(id, v74))).to.deep.equal(['ok', 'ok', 'untested', 'unavailable', 'unavailable', 'untested'])
    expect([24, 26, 'wifi'].map((id) => tweakStatus(id, v70))).to.deep.equal(['ok', 'unavailable', 'ok'])
    expect(tweakStatus(10, fromVersion('59.00.502A'))).to.equal('ok')
    expect(tweakStatus(26, fromVersion('59.00.502A'))).to.equal('unavailable')
    expect(tweakStatus(26, null)).to.equal('ok')
  })

  it('blocks the Android Auto app where it restarts the car over and over', () => {
    expect(['59.00.502A', '70.00.100A', '70.00.367A', '74.00.324A'].map((version) => tweakStatus(25, fromVersion(version))))
      .to.deep.equal(['ok', 'unavailable', 'unavailable', 'unavailable'])
    expect(tweakWarning(25, fromVersion('74.00.324A'))).to.include('over and over')
    expect(tweakWarning('wifi', fromVersion('70.00.100A'))).to.equal('')
    const build = fs.readFileSync(path.join(__dirname, '../../app/assets/js/build-tweaks.js'), 'utf8')
    expect(build).to.include('works_up_to 5 "ANDROID AUTO')
  })

  it('offers the Android Auto mod only where it works', () => {
    expect(FIRMWARES.map(({ group }) => tweakStatus('androidAuto', { group }) === 'ok')).to.deep.equal(FIRMWARES.map(({ group }) => group === 8))
    expect(tweakWarning('androidAuto', fromVersion('70.00.100A'))).to.include('74.00.324A')
    expect(tweakWarning(25, fromVersion('74.00.324A'))).to.include('Wireless Android Auto')
  })
})
