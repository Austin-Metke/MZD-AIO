/* ************************************************************************** *\
** ************************************************************************** **
** MZD-AIO-TI                                                                 **
** By: Trezdog44 - Trevor Martin                                              **
** http://mazdatweaks.com                                                    **
** ©2020 Trevelopment                                                         **
**                                                                            **
** index.js - Helper javascript functions for the main view using electron    **
** renderer process modules.                                                  **
**                                                                            **
** ************************************************************************** **
\* ************************************************************************** */
/* jshint esversion:8, -W033, -W117, -W097, -W116 */
const { nativeImage, shell } = require('electron')
const { app, dialog, clipboard } = window.appBridge // set up by preload.js
const _ = require('lodash')
const fs = require('fs')
const ipc = require('electron').ipcRenderer
const Config = require('electron-store').default
const settings = new Config({ 'name': 'aio-data' })
const persistantData = new Config({ 'name': 'aio-persist' })
const dataObj = new Config({ 'name': 'aio-data-obj' })
const lastView = new Config({ 'name': 'aio-last' })
const userThemes = new Config({ 'name': 'user-themes' })
const casdkApps = new Config({ 'name': 'casdk' })
const speedoSave = new Config({ 'name': 'MZD_Speedometer' })
const { writeFileSync } = require('fs')
const isDev = !app.isPackaged
const path = require('path')
const os = require('os')
const drivelist = require('drivelist') // Module that gets the list of available USB drives
// Copy folders, concatenate tweak files, convert line endings, delete and unzip
const { copydir, appendFiles, convertToLF, removePath, removeMatching, extract } = require(path.join(app.getAppPath(), 'lib/fs-utils.js'))
const firmwares = require(path.join(app.getAppPath(), 'lib/firmware.js'))
const launcher = require(path.join(app.getAppPath(), 'lib/launcher.js'))
const usb = require(path.join(app.getAppPath(), 'lib/usb.js'))
const androidAuto = require(path.join(app.getAppPath(), 'lib/android-auto.js'))
var copyFolderLocation = persistantData.get('copyFolderLocation', app.getPath('desktop'))
var visits = persistantData.get('visits', 0)
var hasSpeedCamFiles = false // fs.existsSync(`${app.getPath('userData')}/speedcam-patch/`)
var translateSchema, langPath, lang, langDefault
var colordir = path.join(app.getAppPath(), '../color-schemes/') // Color scheme files, shipped next to the app (extraResources)
var hasColorFiles = fs.existsSync(`${colordir}`)
var androidAutoDir = path.join(app.getAppPath(), '../android-auto-mod/') // Release of the Wireless Android Auto Mod, shipped the same way
var approot = app.getAppPath()
var builddir = `${approot}/files/tweaks/` // Location of tweak files (as .txt files)
var logFileName = 'MZD_LOG' // Name of log file (without extension)
const logFile = path.join(app.getPath('userData'), `${logFileName}.htm`) // The app folder is read-only once installed
var varDir = `${app.getPath('userData')}/background/` // Location of files with saved variables
var getBackground = `${varDir}/background.png`
var date = function () { return new Date() }
var dataURL = ''
var aioURL = ''
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = true
var helpClick = false
var updateVer = 290
// require('./lib/log')('MZD-AIO-LOG')
// var output = process.stdout
// var errorOutput = process.stderr
/* TODO: REMOVE LOGS */
/* console.debug("colorfiles: "+hasColorFiles)
console.debug("speedcamfiles: "+hasSpeedCamFiles) */
// console.debug(visits)
/* END LOGS */
// Manage unhandled exceptions as early as possible
process.on('uncaughtException', (e) => {
  console.error(`Caught unhandled exception: ${e}`)
  dialog.showErrorBox('Caught unhandled exception: ' + (`${e}` || 'Unknown error message'), 'You can report this error to aio@mazdatweaks.com\nor open in issue in the repo https://github.com/Trevelopment/MZD-AIO')
  app.quit()
})
lang = persistantData.get('lang', 'english')
if (window.location.pathname.includes('joiner')) {
  langPath = `../lang/${lang}.aio.json`
  langDefault = '../lang/english.aio.json'
  translateSchema = require('../lang/aio.schema.json')
} else {
  langPath = `${app.getAppPath()}/lang/${lang}.aio.json`
  langDefault = `${app.getAppPath()}/lang/english.aio.json`
  translateSchema = require(`${app.getAppPath()}/lang/aio.schema.json`)
}
var langObj = require(langPath)
var langDef = require(langDefault)
langObj = _.merge(langDef, langObj)
/* IDEA FOR AIO BG PICKER
var bg-images = []
fs.readdir('./background-images/', (err, files) => {
files.forEach(file => {
console.debug(file)
bg-images.push('<img src="file">')
})
})
const testFolder = './background-images/'
var bgpics = []
fs.readdir(testFolder, (err, files) => {
  files.forEach(file => {
    bgpics.push('<img src="'+file+'" alt="" >')
    console.debug(file)
  })
})
*/

/* Create Temporary Folder To Hold Images Before Compiling */
if (!fs.existsSync(varDir)) {
  fs.mkdirSync(varDir, { recursive: true })
}

function runAAPatcher (apk) {
  // require('./assets/js/aapatcher.js')(apk)
}

function runInstallCSApp () {
  require('./assets/js/installCS.js')()
}
/* Clock for Background preview */
function startTime () {
  var today = new Date()
  var h = today.getHours()
  var m = today.getMinutes()
  // var s = today.getSeconds()
  m = checkTime(m)
  // s = checkTime(s)
  $('#clock').html(`${h}:${m}`)
  var t = setTimeout(startTime, 10000)
  formatDateCustom(2)
}

function checkTime (i) {
  if (i < 10) { i = '0' + i } // add zero in front of numbers < 10
  return i
}

ipc.on('open-copy-folder', openCopyFolder)

function openCopyFolder () {
  var openCopy = `${persistantData.get('copyFolderLocation', copyFolderLocation)}/_copy_to_usb/`
  if (!fs.existsSync(openCopy)) {
    fs.mkdirSync(openCopy, { recursive: true })
  }
  shell.openPath(openCopy).then((err) => {
    if (err) {
      bootbox.alert({
        message: `"${copyFolderLocation.replace('config', '')}" Does Not Exist.  Click "Start Compilation" to Run The Tweak Builder and Create the _copy_to_usb Folder.`
      })
    }
  })
}

function openApkFolder () {
  shell.openPath(path.normalize(path.join(app.getAppPath(), '../castscreenApp/')))
}

function openDlFolder () {
  shell.openPath(path.normalize(colordir))
}

function openDefaultFolder () {
  shell.openPath(path.normalize(path.join(app.getAppPath(), '../background-images/default/')))
}

function autoHelp () {
  $.featherlight('views/autoHelp.htm', { closeSpeed: 500, variant: 'autoHelpBox' })
}

function myStance () {
  // $.featherlight('views/stance.htm', { closeSpeed: 2000, variant: 'myStance', afterClose: updateNotesCallback })
  updateNotesCallback()
}

function announcement () {
  if (persistantData.get('visits', 0) % 20 === 0) {
	  showAnnouncement()
  }
}

function dataCheck () {
  persistantData.delete('updateAvailable')
  localStorage.setItem(`dat${updateVer}`, true)
}

function showAnnouncement () {
  if (persistantData.get('anon', false)) {
    $.featherlight(aioURL, { closeSpeed: 1000, variant: 'announcementWindow' })
  }
}

function hideAnnouncement (anonNum) {
  $('.communicationFile').hide()
  $.featherlight.close()
  localStorage.setItem('anoncmnt', anonNum)
}

function anonData (anonNum) {
  localStorage.setItem('anondat', anonNum)
}

function updateNotes () {
  bootbox.hideAll()
  $.get('views/update.htm', function (data) { $('#changelog').html(data) })
  bootbox.dialog({
    title: `New in MZD-AIO ${app.getVersion()}`,
    message: `<div id='changelog'></div>`,
    className: 'update-info',
    size: 'large',
    closeButton: true
  })
  persistantData.set('updated', true)
}

function firstTimeVisit () {
  if (persistantData.get('updateVer', 0) < updateVer) {
    myStance()
    settings.set('reset', true)
    lastView.clear()
    if(persistantData.has('updateVer')) {
      updateNotes()
    }
    persistantData.set('updateVer', updateVer)
    persistantData.set('updated', false)
    persistantData.delete('ver270')
    persistantData.delete('message-502')
    persistantData.delete('message-503')
    persistantData.delete('message-504')
    persistantData.delete('new-update-first-run')
    persistantData.delete('keepBackups')
    persistantData.delete('testBackups')
    persistantData.delete('skipConfirm')
    persistantData.delete('transMsg')
    persistantData.delete('delCopyFolder')
    persistantData.delete('known-issues-58')
    persistantData.delete('known-issues-59')
  } else {
    updateNotesCallback()
  }
}

function updateNotesCallback () {
  if (visits > 0) {
    if (!persistantData.get('updated', false)) {
      updateNotes()
    }
  } else {
    persistantData.set('visits', 1)
    persistantData.set('updated', true)
    bootbox.alert({
      title: 'Welcome to MZD-AIO',
      message: '<p>This app puts tweaks for your Mazda Connect system on a USB drive. You install them in the car by touch, without a keyboard.</p><p><b>All changes are at your own risk.</b> They can damage the infotainment system or leave it unusable. Read the notes for each tweak, start with a few, and keep the USB drive with the backups.</p>',
      buttons: { ok: { label: 'I understand' } },
      closeButton: false,
      className: 'first-time-dialog'
    })
  }
  dataCheck()
}

function helpDropdown () {
  document.getElementById('helpDrop').hidden = false
}

function closeHelpDrop () {
  document.getElementById('helpDrop').hidden = true
}

function toggleMenu (open) {
  const menu = document.getElementById('aioMenu')
  menu.hidden = !(open === undefined ? menu.hidden : open)
  document.getElementById('aioMenuShade').hidden = menu.hidden
  document.getElementById('menuButton').setAttribute('aria-expanded', !menu.hidden)
}
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return
  toggleMenu(false)
  closeHelpDrop()
})

function toggleFullScreen () {
  ipc.send('toggle-fullscreen')
  $('.icon-fullscreen').toggleClass('icon-fullscreen-exit')
}
// The short links on trevelopment.win no longer work
const LINKS = {
  copyleft: 'https://www.gnu.org/licenses/gpl-3.0.html',
  'cmu-autorun': 'https://github.com/Trevelopment/cmu-autorun',
  pullrequest: 'https://github.com/Austin-Metke/MZD-AIO/pulls',
  releases: 'https://github.com/Austin-Metke/MZD-AIO/releases',
  touchtune: 'https://github.com/Miatafy/TouchTune',
  mazda3revolution: 'https://www.mazda3revolution.com/forums/2014-2018-mazda-3-skyactiv-audio-electronics/'
}
function externalLink (link) {
  shell.openExternal(LINKS[link] || 'https://mazdatweaks.com')
}

function cleanArray (actual) {
  var newArray = []
  for (var i = 0; i < actual.length; i++) {
    if (actual[i]) {
      newArray.push(actual[i])
    }
  }
  return newArray
}

function copyCode (x) {
  $(x).select()
  var copyText = document.execCommand('Copy')
  if (copyText) snackbar('Copied "' + $(x).val() + '" to clipboard')
}

function donate () {
  shell.openExternal('https://mazdatweaks.com')
}
// Returns list of USB Drives
async function getUSBDrives () {
  var disks = []
  try {
    var dsklst = await drivelist.list()
  } catch (e) {
    console.error('Error finding USB drives')
    return disks
  }
  for (var i = 0; i < dsklst.length; i++) {
    if (!dsklst[i].isSystem && dsklst[i].mountpoints[0]) {
      disks.push({ 'name': dsklst[i].device, 'desc': dsklst[i].description, 'mp': dsklst[i].mountpoints[0].path })
    }
  }
  return disks
}

function getParameterByName (name, url) {
  if (!url) url = window.location.href
  url = url.toLowerCase() // This is just to avoid case sensitiveness
  name = name.replace(/[[\]]/g, '\\$&').toLowerCase() // This is just to avoid case sensitiveness for query parameter name
  var regex = new RegExp('[?&]' + name + '(=([^&#]*)|&|#|$)')
  var results = regex.exec(url)
  if (!results) return '' // url.substr(url.lastIndexOf('/') + 1)
  if (!results[2]) return ''
  return decodeURIComponent(results[2].replace(/\+/g, ' '))
}

function toggleOverDraws () {
}

function writeRotatorVars (imgs) {
  if (imgs > 1) {
    fs.writeFileSync(`${varDir}/bg-rotator.txt`, `BG_STEPS=${imgs}\nBG_SECONDS=${imgs * $('#bgRotatorSeconds').val()}\nBG_SEC_EACH=${$('#bgRotatorSeconds').val()}\nBG_WIDTH=${imgs * 800}`)
  } else {
    fs.writeFileSync(`${varDir}/bg-rotator.txt`, '')
  }
}

function saveAIOLogHTML () {
  var a = document.body.appendChild(document.createElement('a'))
  a.download = 'AIO_Log.html'
  a.href = 'data:text/html,' + document.getElementById('aio-comp-log').innerHTML
  a.click()
}

function checkForUpdate () {
  externalLink('releases')
}

function formatDateCustom (dateFormatType) {
  var currentTime = new Date()
  var dateStr = null

  // Dissect month (0-11) & day (1-31)
  var month = currentTime.getMonth() + 1
  var day = currentTime.getDate()

  // numeric date output start
  // comment this block for standard
  var dayStr = ((day < 10) ? ('0' + day) : day)
  var monthStr = ((month < 10) ? ('0' + month) : month)
  // 1 For Date Format dd.mm.
  if (dateFormatType === 1) {
    dateStr = dayStr + '.' + monthStr + '.'
    // $('#date').css({'right':'35px','top':'6px','font-size':'18px'})
  } else if (dateFormatType === 2) {
    dateStr = monthStr + '/' + dayStr
    // $('#date').css({'right':'35px','top':'6px','font-size':'18px'})
  } else { // if (dateFormatType === 0)
    dateStr = currentTime.toISOString().substring(0, 10)
    // $('#date').css({'right':'35px','top':'6px','font-size':'18px'})
  }
  $('#date').text(dateStr)
}

function getAIOver () {
  return app.getVersion()
}

function showCompatibility () {
  bootbox.alert({
    title: 'Compatibility',
    className: 'compatibility',
    message: `<p>For Mazda Connect systems with firmware 55, 56, 58, 59, 70 and 74. The newer Mazda Connect without a touchscreen menu (2019 Mazda 3 and later designs) is a different system and is not supported.</p>
      <table class="compat"><thead><tr><th>Firmware</th><th>How the installation starts in the car</th></tr></thead><tbody>
      <tr><td>55 to 59.00.4xx</td><td>By itself, from the USB drive</td></tr>
      <tr><td>59.00.502 to 70</td><td>With the launcher on the USB drive. Not confirmed on these versions. If it does not start, a serial connection is needed.</td></tr>
      <tr><td>74.00.324</td><td>With the launcher on the USB drive</td></tr>
      <tr><td>74.00.331 and newer</td><td>With the launcher, not confirmed. There is no public firmware file to repair these versions.</td></tr></tbody></table>
      <p>Uninstall all tweaks before you update the firmware.</p>`
  })
}

function toggleTips () {
  showSpdHints = !showSpdHints
  showSpdHints ? $('#SpdOpsTips').slideDown() : $('#SpdOpsTips').slideUp()
}

function numberReplacer (key, value) {
  if (key === 'pos' && value !== null) {
    value = value.toString()
  }
  return value
}

function replaceInFile (someFile, toReplace, replacement, callback) {
  fs.readFile(someFile, 'utf8', function (err, data) {
    if (err) {
      err = err.toString()
      dialog.showErrorBox('ERROR', err)
      return console.error(err)
    }
    var re = new RegExp(toReplace, 'g')
    var result = data.replace(re, replacement)
    fs.writeFile(someFile, result, 'utf8', function (err) {
      if (err) {
        err = err.toString()
        dialog.showErrorBox('ERROR', err)
        return console.error(err)
      }
      if (typeof callback === 'function') callback()
    })
  })
}

function updateBgModal () {
  $('#infotnmtBG,#modalimg').attr('src', `${getBackground}`)
}
