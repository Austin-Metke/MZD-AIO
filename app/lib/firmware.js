/* jshint esversion:8, -W033, -W117, -W097 */
'use strict'
/**
 * What each Mazda Connect firmware can do. The groups are the COMPAT_GROUPs
 * tweaks.sh works out in the car (see compatibility_check in 00_start.txt),
 * the car always has the last word: this is for showing it before building.
 */

// locked: the car does not run tweaks from a USB drive until autorun is installed
const FIRMWARES = [
  { id: '55', group: 1, label: '55 or 56', locked: false },
  { id: '58', group: 2, label: '58', locked: false },
  { id: '59.3', group: 3, label: '59.00.3xx', locked: false },
  { id: '59.4', group: 4, label: '59.00.4xx', locked: false },
  { id: '59.5', group: 5, label: '59.00.502 or newer', locked: true },
  { id: '70', group: 6, label: '70.00.000 – 70.00.360', locked: true },
  { id: '70.4', group: 7, label: '70.00.361 or newer', locked: true },
  { id: '74', group: 8, label: '74.00.xxx', locked: true, latest: true }
]

/** Firmware for a version as the car shows it, e.g. "74.00.324A" or "59.00.502A-NA". null if AIO does not support it. */
function fromVersion (version) {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(String(version || ''))
  if (!match || Number(match[2]) !== 0) return null
  const major = Number(match[1])
  const build = Number(match[3])
  let id = null
  if (major === 55 || major === 56) id = '55'
  else if (major === 58) id = '58'
  else if (major === 59) id = build < 400 ? '59.3' : build < 500 ? '59.4' : '59.5'
  else if (major === 70) id = build <= 360 ? '70' : '70.4'
  else if (major >= 74) id = '74'
  return byId(id)
}

function byId (id) {
  return FIRMWARES.find((firmware) => firmware.id === id) || null
}

// Tweaks by option id, or by name for the ones that are not in the option list.
// Keep in step with addUntestedOnV74() in build-tweaks.js.
const UNTESTED_ON_74 = [24, 27, 28, 'wifi', 'sshbringback', 'casdk']
// The scripts skip these themselves on newer firmware. 25 is the Android Auto
// app: owners report that it restarts v70 and v74 over and over
// (https://miatafy.com/resources/aio-on-v74/)
const LAST_GROUP = { 10: 5, 21: 4, 25: 5, 26: 4 }
// The Wireless Android Auto Mod is made for one firmware, 74.00.324A
const FIRST_GROUP = { androidAuto: 8 }

// Known side effects reported by owners, shown with the tweak
const WARNINGS = {
  wifi: { from: 8, text: 'Cars with wireless CarPlay already have the WiFi menu, and owners report that wireless CarPlay stops working. Leave this off if your car has it.' },
  sshbringback: { from: 8, text: 'Writes login files to a protected part of the system. This could not be tested without a car.' },
  19: { from: 8, text: 'Some cars with factory wireless CarPlay restart while driving with this app installed.' },
  25: { from: 6, text: 'Restarts v70 and v74 systems over and over. On 74.00.324A choose Wireless Android Auto instead.' },
  androidAuto: { from: 1, text: 'Only for 74.00.324A, and not for cars with factory wireless CarPlay. Needs a USB Wi-Fi dongle with a Realtek RTL8811AU or RTL8821AU chip that stays in the USB port.' }
}

function tweakWarning (tweak, firmware) {
  const warning = WARNINGS[tweak]
  return warning && firmware && firmware.group >= warning.from ? warning.text : ''
}

/** 'ok', 'untested' (skipped by the car unless allowed) or 'unavailable'. */
function tweakStatus (tweak, firmware) {
  if (!firmware) return 'ok'
  if (firmware.group > (LAST_GROUP[tweak] || Infinity) || firmware.group < (FIRST_GROUP[tweak] || 0)) return 'unavailable'
  if (firmware.group === 8 && UNTESTED_ON_74.includes(tweak)) return 'untested'
  return 'ok'
}

module.exports = { FIRMWARES, fromVersion, byId, tweakStatus, tweakWarning, UNTESTED_ON_74 }
