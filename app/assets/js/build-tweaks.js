/* ************************************************************************** *\
|** ************************************************************************ **|
|** MZD-AIO-TI                                                               **|
|** By: Trezdog44 - Trevor Martin                                            **|
|** http://mazdatweaks.com                                                   **|
|** ©2020 Trevelopment                                                       **|
|**                                                                          **|
|** build-tweaks.js - The main 'builder' component copys neccesary files to  **|
|** a temporary folder for copying to a usb additionaly                      **|
|** gives the option to copy files directly to an available usb drive.       **|
|**                                                                          **|
|** ************************************************************************ **|
\* ************************************************************************** */
/* jshint esversion:8, -W033, -W117, -W097 */
var AIO_LOG = '' // Log of the build, as markdown
var AIO_LOG_HTML = ''
var fileCount = 0 // Number of files in the Queue
var opsComplete = false // Flag to signal writing of tweaks.sh file is completed
var filesComplete = true // Flag to signal the files have all been copied
var errFlag = false // Error flag
var copySwapfile = false // Swapfile flag
var tweaks2write = [] // Queue for order consistantcy writing tweaks.sh (Always starts with 00_intro.txt)
var tmpdir = path.normalize(path.join(persistantData.get('copyFolderLocation', app.getPath('desktop')), '_copy_to_usb')) // Place to hold USB drive files before copying
var themeColor = 'Red' // Default color
var tweaksFileName = 'tweaks' // Filename for tweaks.sh
var userOps = null
var swapdest = ''
var keeplog = true
/*                                      *********\
|*  START BUILD OF TWEAKS.SH & ASSOCIATED FILES *|
\**********                                     */
function buildTweakFile (user, apps) {
  userOps = user
  keeplog = !user.autorun.serial
  AIO_LOG = `# __MZD-AIO-TI__ ${app.getVersion()}| MZD All In One Tweaks Installer\n#### AIO COMPILATION LOG - ${Date()}\r\n___\n- *START!*\n`
  AIO_LOG_HTML = `<button class="w3-btn w3-hover-teal w3-display-bottomright w3-margin" onclick="saveAIOLogHTML()">Save Log (HTML)</button><div id="aio-comp-log" class="aio-comp-log"><h1><b>MZD-AIO-TI ${app.getVersion()}</b> | MZD All In One Tweaks Installer</h1><br><h4> AIO COMPILATION LOG - ${Date()}</h4><hr><div><ul><li><b><i>START!</i></b></li>`
  /* Set _copy_to_usb folder location */
  tmpdir = path.normalize(path.join(persistantData.get('copyFolderLocation', app.getPath('desktop')), '_copy_to_usb'))
  /* Start building tweaks.sh */
  tweaks2write = [`${builddir}00_intro.txt`]
  /* * Add Variables * */
  tweakVariables(user)
  tweaks2write.push(`${builddir}00_v74.txt`)
  tweaks2write.push(`${builddir}00_start.txt`)
  /* Start Writing Log Files */
  AIO_LOG += `- Tweak Files Location: ${tmpdir}\r\n`
  AIO_LOG_HTML += `<li><b>Tweak Files Location: ${tmpdir}</b></li>`
  // The page is not reloaded between builds
  opsComplete = false
  filesComplete = true
  errFlag = false
  copySwapfile = false
  swapdest = ''
  fileCount = 0
  buildPanel.start(tmpdir)
  saveInstallerOps(user)
  if (fs.existsSync(`${tmpdir}`)) {
    aioLog('Delete old _copy_to_usb folder...')
  }
  // delete tmp folder if it exists and make new tmpdir
  removePath(`${tmpdir}`, (err) => {
    if (err) {
      let m = `Error occured while deleting old '_copy_to_usb' folder: ${err}\n Try closing all other running programs and folders before compiling.`
      aioLog(m, m)
      return
    }
    fs.mkdir(`${tmpdir}`, { recursive: true }, (err) => {
      if (err) {
        aioLog(err, err)
        return
      }
      buildTweaksConfig(user, apps)
    })
  })
}

function buildTweaksConfig (user, apps) {
  setTimeout(() => {
    try {
      addFiles(user, apps)
    } catch (e) {
      aioLog('The build stopped', e)
    }
  }, 1000)
}

function addFiles (user, apps) {
  /* Unified USB Mod Installer (cmu-autorun sdcard master-run method) */
  if (user.autorun.usbmods && !user.restore.full) {
    buildUsbModInstaller(user)
    return
  }
  /* Autorun Script Installer */
  if (user.autorun.installer && !user.restore.full) {
    buildAutorunInstaller(user)
    return
  }
  /* Only the Android Auto mod: finishBuild adds it, there is no tweaks.sh */
  if (hasAndroidAuto(user) && user.androidAuto.only) {
    opsComplete = true
    printAIOlog()
    return
  }
  try {
    fs.mkdirSync(`${tmpdir}/config/`, { recursive: true })
  } catch (e) {
    var m = `${e} - Error occured while creating '_copy_to_usb' folder. Try closing all other running programs and folders before compiling.`
    aioLog(e.message, m)
    return
  }
  // The Android Auto mod needs the launcher, so there is no run.sh with it
  tweaksFileName = user.runsh && !hasAndroidAuto(user) ? 'run' : 'tweaks'
  /* Full System Restore Script */
  if (user.restore.full) {
    fullSystemRestore(user)
    return
  }
  /* CASDK Installer */
  if (user.casdk.inst || user.casdk.uninst) {
    if (apps) {
      buildCASDK(user, apps)
      removePath(`${tmpdir}/config/`)
      removePath(`${tmpdir}/config_org/`)
      return
    }
  }
  // first back up JCI folder if chosen
  if (user.mainOps.includes(1)) {
    addTweak('00_backup.txt')
  }
  if (user.mainOps.includes(0) || user.options.includes(21)) {
    addUntestedOnV74('ENABLE WIFI', () => addTweak('00_wifi.txt'))
  }
  if (user.mainOps.includes(4) || user.options.includes(21)) {
    addUntestedOnV74('SSH_BRINGBACK', () => addTweak('00_sshbringback.txt'))
  }
  if (user.options.includes(16)) {
    fs.mkdirSync(`${tmpdir}/config/blank-album-art-frame/jci/gui/common/images/`, { recursive: true })
    var inStr = fs.createReadStream(`${varDir}/no_artwork_icon.png`)
    inStr.on('error', function (err) {
      aioLog('ERROR: NO BLANK ALBUM ART CHOSEN')
      ipc.send('default-blnk-art')
      setTimeout(() => {
        var inStr2 = fs.createReadStream(`${varDir}/no_artwork_icon.png`)
        inStr2.on('error', function (err) {
          console.error(err.toString())
          aioLog(err, 'Error: Missing Blank Album Art')
        })
        inStr2.on('open', function () {
          addBlankAlbumArt(user, this)
        })
        inStr2.on('close', function () {
          if (this.errored) return // 'close' also follows 'error', which already stopped the build
          aioLog('Missing Blank Album Art... Using Default')
          checkForColorScheme(user)
        })
      }, 3000)
    })
    inStr.on('open', function () {
      addBlankAlbumArt(user, this)
    })
    inStr.on('close', function () {
      if (this.errored) return // 'close' also follows 'error', where the fallback above continues the build
      aioLog('Blank Album Art Copy Successful!')
      checkForColorScheme(user)
    })
  } else {
    checkForColorScheme(user)
  }
}

function addBlankAlbumArt (user, inStr) {
  var outStr = fs.createWriteStream(`${tmpdir}/config/blank-album-art-frame/jci/gui/common/images/no_artwork_icon.png`)
  outStr.on('open', () => {
    // addTweakDir('blank-album-art-frame', true)
  })
  outStr.on('close', () => {
    // aioLog('Blank Album Art Copy Successful!')
  })
  outStr.on('error', (err) => {
    aioLog(err, 'Blank Album Art Copy FAILED!')
  })
  inStr.pipe(outStr)
}
/* Check For Color Scheme Tweak */
function checkForColorScheme (user) {
  if (user.mainOps.includes(3)) {
    if (user.colors > 16) {
      customTheme(themeColor, user)
    } else if (user.colors < 8 || user.colors === 11) { // 11 for CarOS theme
      setColor(themeColor, user)
    } else {
      setTheme(themeColor, user)
    }
  } else {
    buildTweak(user)
  }
}

function customTheme (color, user) {
  if (user.customTheme) {
    if (user.customTheme[0].substr(user.customTheme.length - 4) === 'jci') {
      aioLog(`Copying ${user.customTheme} Theme Folder`)
      copydir(`${user.customTheme}`, `${tmpdir}/config/color-schemes/theme/jci/`, function (stat, filepath, filename) {
        if (stat === 'file' && path.extname(filepath) !== '.png') {
          return false
        }
        return true
      }, (err) => {
        if (err) { aioLog(err, err) } else { aioLog(`Custom Theme Copied Successfully.`) }
        buildTweak(user)
      })
    } else {
      aioLog(`ERROR: INVALID THEME FOLDER`, `ERROR: INVALID THEME FOLDER: ${user.customTheme[0].substr(user.customTheme.length - 4)}   Please Select a 'jci' Folder To Use Custom Theme`)
    }
  } else {
    aioLog(`Custom theme not found, Copy the jci folder from a MZD Theme Package to '/config/color-schemes/theme/' To Use Your Theme`)
    fs.mkdirSync(`${tmpdir}/config/color-schemes/theme/jci/`, { recursive: true })
    buildTweak(user)
  }
}

function setTheme (color, user) {
  aioLog(`Unzipping ${color} Theme Folder`)
  extract(`${builddir}/config/themes/${color}.zip`, { dir: `${tmpdir}/config/color-schemes/theme/` }, (err) => {
    if (err) { aioLog(err, err) }
    aioLog(`${color} Theme Folder Unzipped & Added.`)
    if (!user.useColorBG) {
      if (fs.existsSync(`${tmpdir}/config/color-schemes/theme/jci/gui/common/images/background.png`)) {
        fs.unlinkSync(`${tmpdir}/config/color-schemes/theme/jci/gui/common/images/background.png`)
      }
      aioLog('Removed Theme Background')
    }
    if (fs.existsSync(`${tmpdir}/config/color-schemes/theme/jci/gui/common/images/no_artwork_icon.png`)) {
      fs.unlinkSync(`${tmpdir}/config/color-schemes/theme/jci/gui/common/images/no_artwork_icon.png`)
    }
    if (fs.existsSync(`${tmpdir}/config/color-schemes/theme/jci/gui/apps/system/controls/OffScreen/images/OffScreenBackground.png`)) {
      fs.unlinkSync(`${tmpdir}/config/color-schemes/theme/jci/gui/apps/system/controls/OffScreen/images/OffScreenBackground.png`)
    }
    buildTweak(user)
  })
}

function setColor (color, user) {
  if (!fs.existsSync(`${tmpdir}/config/color-schemes`)) {
    fs.mkdirSync(`${tmpdir}/config/color-schemes`, { recursive: true })
  }
  aioLog(`Unzipping ${color} color theme folder`)
  extract(`${colordir}/${color}/jci.zip`, { dir: `${tmpdir}/config/color-schemes/${color}` }, (err) => {
    if (err) { aioLog(err, err) }
    aioLog(`${color} Color Scheme Folder Unzipped... Continue Build.`)
    buildTweak(user)
    if (user.colors === 1) {
      fs.createReadStream(`${colordir}/Blue/_skin_jci_bluedemo.zip`).pipe(fs.createWriteStream(`${tmpdir}/config/color-schemes/Blue/_skin_jci_bluedemo.zip`))
      aioLog(`Copying Blue Color Scheme For Navigation`)
    }
    if (!user.useColorBG) {
      if (fs.existsSync(`${tmpdir}/config/color-schemes/${color}/jci/gui/common/images/background.png`)) {
        fs.unlinkSync(`${tmpdir}/config/color-schemes/${color}/jci/gui/common/images/background.png`)
      }
      aioLog('Removed Color Scheme Background')
    }
    if (fs.existsSync(`${tmpdir}/config/color-schemes/${color}/jci/gui/apps/system/controls/OffScreen/images/OffScreenBackground.png`)) {
      fs.unlinkSync(`${tmpdir}/config/color-schemes/${color}/jci/gui/apps/system/controls/OffScreen/images/OffScreenBackground.png`)
    }
    if (fs.existsSync(`${tmpdir}/config/color-schemes/${color}/jci/gui/common/images/no_artwork_icon.png`)) {
      fs.unlinkSync(`${tmpdir}/config/color-schemes/${color}/jci/gui/common/images/no_artwork_icon.png`)
    }
  })
}

function buildTweak (user) {
  // ****************************************************/
  // **********Write uninstalls first********************/
  // ****************************************************/
  if (user.options.includes(101)) {
    addTweak('01_touchscreen-u.txt')
  }
  if (user.options.includes(102)) {
    addTweak('02_disclaimer-u.txt')
  }
  if (user.options.includes(103)) {
    addTweak('03_warning-u.txt')
    addTweakDir('safety-warning-reverse-camera', false)
  }
  if (user.options.includes(104)) {
    addTweak('04_sensor-u.txt')
    addTweakDir('transparent-parking-sensor', false)
  }
  if (user.options.includes(105)) {
    addTweak('05_mainloop-u.txt')
  }
  if (user.options.includes(106)) {
    addTweak('06_listloop-u.txt')
  }
  if (user.options.includes(107)) {
    addTweak('07_shorterdelay-u.txt')
    addTweak('07_listbeep-u.txt')
  }
  if (user.options.includes(108)) {
    addTweak('08_sysbeep-u.txt')
  }
  if (user.options.includes(109)) {
    addTweak('09_audioorder-u.txt')
  }
  if (user.options.includes(110)) {
    addTweak('10_pausemute-u.txt')
  }
  if (user.options.includes(111)) {
    addTweak('11_msgreplies-u.txt')
  }
  if (user.options.includes(112)) {
    addTweak('12_diag-u.txt')
  }
  if (user.options.includes(113)) {
    addTweak('13_boot-u.txt')
    addTweakDir('bootanimation', false)
  }
  if (user.options.includes(114)) {
    addTweak('14_bgart-u.txt')
    addTweakDir('bigger-album-art', false)
  }
  if (user.options.includes(115)) {
    addTweak('15_btnbackground-u.txt')
    addTweakDir('NoButtons', false)
  }
  if (user.options.includes(116)) {
    addTweak('16_blnkframe-u.txt')
    addTweakDir('blank-album-art-frame', false)
  }
  if (user.options.includes(118)) {
    addTweak('18_swapfile-u.txt')
  }
  if (user.options.includes(122)) {
    addTweak('22_fuel-u.txt')
    addTweakDir('FuelConsumptionTweak', false)
  }
  if (user.options.includes(121)) {
    addTweak('08_orderflac-u.txt')
    addTweakDir('media-order-patching', false)
  }
  if (user.options.includes(126)) {
    addTweak('26_usbaudiomod-u.txt')
    addTweakDir('USBAudioMod', false)
  }
  if (user.mainOps.includes(106)) {
    addTweak('00_bgrotator-u.txt')
    addTweakDir('BackgroundRotator', false)
  }
  if (user.options.includes(124)) {
    addTweak('24_castscreen-u.txt')
  }
  if (user.options.includes(117)) {
    addTweak('17_videoplayer-u.txt')
  }
  if (user.options.includes(119)) {
    addTweak('19_speedo-u.txt')
  }
  if (user.options.includes(125)) {
    addTweak('25_androidauto-u.txt')
  }
  if (user.options.includes(127)) {
    addTweak('27_aioapp-u.txt')
  }
  if (user.mzdmeter.uninst) {
    addTweak('28_mzdmeter-u.txt')
  }
  // ****************************************************/
  // ******************Write Installs********************/
  // ****************************************************/
  if (user.mainOps.includes(3)) {
    if (user.colors === 0) {
      addTweak('21_colors-u.txt')
    } else if (user.colors < 8 || user.colors === 11) {
      addTweak('21_colors-i.txt')
    } else {
      addTweak('21_theme-i.txt')
    }
  }
  if (user.options.includes(1)) {
    addTweak('01_touchscreen-i.txt')
  }
  if (user.options.includes(2)) {
    addTweak('02_disclaimer-i.txt')
  }
  if (user.options.includes(3)) {
    addTweak('03_warning-i.txt')
    addTweakDir('safety-warning-reverse-camera', true)
  }
  if (user.options.includes(4)) {
    addTweak('04_sensor-i.txt')
    addTweakDir('transparent-parking-sensor', true)
  }
  if (user.options.includes(5)) {
    addTweak('05_mainloop-i.txt')
    addTweakDir('main-menu-loop', true)
  }
  if (user.options.includes(6)) {
    addTweak('06_listloop-i.txt')
    addTweakDir('list-loop', true)
  }
  if (user.options.includes(7)) {
    addTweak('07_shorterdelay-i.txt')
  }
  if (user.listbeep) {
    addTweak('07_listbeep-i.txt')
  }
  if (user.options.includes(8)) {
    addTweak('08_sysbeep-i.txt')
  }
  if (user.options.includes(9)) {
    addTweak('09_audioorder-i.txt')
  }
  if (user.options.includes(10)) {
    addTweak('10_pausemute-i.txt')
  }
  if (user.options.includes(19)) {
    addTweak('19_speedo-i1.txt', true)
    switch (user.speedoOps.lang.id) {
      case 1:
        break
      case 2:
        addTweak('19_speedo-spanish.txt', true)
        break
      case 3:
        addTweak('19_speedo-polish.txt', true)
        break
      case 4:
        addTweak('19_speedo-slovak.txt', true)
        break
      case 5:
        addTweak('19_speedo-turkish.txt', true)
        break
      case 6:
        addTweak('19_speedo-french.txt', true)
        break
      case 7:
        addTweak('19_speedo-italian.txt', true)
        break
      case 8:
        addTweak('19_speedo-dutch.txt', true)
        break
      default:
        addTweak('19_speedo-english.txt', true)
    }
    if (user.speedoOps.xph.id === 10) {
      addTweak('19_speedo-mph.txt', true)
    }
    if (user.speedoOps.effic.id === 40) {
      addTweak('19_speedo-kml.txt', true)
    }
    if (user.speedoOps.classicLargeText) {
      addTweak('19_speedo-lrgtxt.txt', true)
    }
    if (user.speedoOps.temperature.id === 43) {
      addTweak('19_speedo-temp.txt', true)
    }
    if (user.speedoOps.modAlt) {
      addTweak('19_speedo-analog.txt', true)
    }
    if (user.speedoOps.simpmod) {
      addTweak('19_speedo_bar.txt', true)
    }
    if (user.speedoOps.bg.id === 30) {
      addTweak('19_speedo-own_background.txt', true)
    } else if (user.speedoOps.bg.id === 31) {
      addTweak('19_speedo-old_background.txt', true)
    }
    if (user.speedoOps.sml.id === 22) {
      addTweak('19_speedo-small_speedo_off.txt', true)
    } else {
      if (user.speedoOps.sbfuel !== 'disable') {
        addTweak('19_sbfuelbar.txt', true)
      }
      if (user.speedoOps.digiclock) {
        addTweak('19_speedo-digiclock.txt', true)
      }
      if (user.speedoOps.sbreverse) {
        addTweak('19_speedo-sbhiderev.txt', true)
      }
      if (!user.speedoOps.sbhideinapp) {
        addTweak('19_speedo-sbdonthide.txt', true)
      }
    }
    addTweak('19_speedo-i2.txt', true)
    addTweakDir('speedometer', true)
    writeSpeedoConfigFile(user)
  }
  if (user.options.includes(21)) {
    addTweak('08_orderflac-i.txt')
    addTweakDir('media-order-patching', true)
  }
  if (user.options.includes(24)) {
    addUntestedOnV74('CASTSCREEN-RECEIVER', () => addTweak('24_castscreen-i.txt'))
    addTweakDir('castscreen-receiver', true)
  }
  if (user.options.includes(11)) {
    addTweak('11_msgreplies-i.txt')
    copyPresetMessageFile()
  }
  if (user.options.includes(13)) {
    addTweak('13_boot-i.txt')
    addTweakDir('bootanimation', true)
  }
  if (user.options.includes(26)) {
    addTweak('26_usbaudiomod-i.txt') // USB Audio Mod Install comes before Bigger Album Art
    addTweakDir('USBAudioMod', true)
  }
  if (user.options.includes(14)) {
    addTweak('14_bgart-i.txt')
    addTweakDir('bigger-album-art', true)
  }
  if (user.options.includes(15)) {
    addTweak('15_btnbackground-i.txt')
    addTweakDir('NoButtons', true)
  }
  if (user.options.includes(16)) {
    addTweakDir('blank-album-art-frame', true)
  }
  if (user.options.includes(17)) {
    addTweak('17_videoplayer-i.txt')
    addTweakDir('videoplayer', true)
  }
  if (user.options.includes(27)) {
    addUntestedOnV74('AIO TWEAKS APP', () => {
      addTweak('27_aioapp-i.txt')
      if (user.screenOffBoot) {
        addTweak('27_aioapp-screenoff.txt')
      }
    })
    addTweakDir('aio-app', true)
  }
  if (user.options.includes(27) || user.options.includes(17)) {
    addTweak('00_storage-i.txt', true)
  }
  if (user.mzdmeter.inst) {
    addUntestedOnV74('MZD METER', () => addTweak('28_mzdmeter-i.txt'))
    addTweakDir('mzdmeter', true)
  }
  if (user.options.includes(22)) {
    addTweak('22_fuel-i.txt')
    addTweakDir('FuelConsumptionTweak', true)
  }
  if (user.options.includes(25)) {
    if (user.aaHUD) {
      addTweakDir('androidauto', true, replaceInFile, `${tmpdir}/config/androidauto/data_persist/dev/bin/headunit-wrapper`, `DEBUG=0`, `DEBUG=1`)
    } else {
      addTweakDir('androidauto', true)
    }
    addWithCheck('works_up_to 5 "ANDROID AUTO HEADUNIT APP"', () => {
      addTweak('25_androidauto-i.txt')
      if (user.aaCarGPS) {
        addTweak('25_androidautocargps.txt')
      } else if (user.aaBetaVer) {
        addTweak('25_androidautorevgps.txt')
      }
      if (user.aaWifi) {
        if (user.aaHUD) {
          addTweakDir('androidautowifi', true, replaceInFile, `${tmpdir}/config/androidautowifi/headunit-wrapper`, `DEBUG=0`, `DEBUG=1`)
        } else {
          addTweakDir('androidautowifi', true)
        }
        addTweak('25_androidautowifi-i.txt')
      }
    })
  }
  if (user.mainOps.includes(4) || user.options.includes(21)) {
    addTweakDir('ssh_bringback', true)
  }
  // disclaimer & order of audio source list
  if (user.options.includes(2) || user.options.includes(9) || user.options.includes(102) || user.options.includes(109)) {
    addTweakDir('audio_order_AND_no_More_Disclaimer', true)
    buildEntList(user)
  }
  // Statusbar Tweaks
  if (user.options.includes(120)) {
    addTweak('20_date-u.txt')
    addTweakDir('date-to-statusbar_mod', false)
  } else if (user.options.includes(20)) {
    if (user.statusbar.d2sbuninst) {
      addTweak('20_date2status-u.txt')
      addTweakDir('date-to-statusbar_mod', false)
    } else if (user.statusbar.d2sbinst) {
      if (user.d2sbOps === 0) {
        addTweak('20_date-iv1.txt')
      } else {
        addTweak('20_date-iv3.3.txt')
      }
      addTweakDir('date-to-statusbar_mod', true)
    }
    if (user.statusbar.uninst) {
      addTweak('20_statusbar_tweaks-u.txt')
    } else {
      addTweak('20_statusbar_tweaks-i.txt')
    }
  }
  if (user.uistyle.uninst) {
    addTweak('20_uistyle-u.txt')
  } else if (user.mainOps.includes(9)) {
    addTweak('20_uistyle-i.txt')
  }
  if (user.uistyle.uninstmain) {
    addTweak('20_mainmenu-u.txt')
  } else if (user.mainOps.includes(8)) {
    addTweak('20_mainmenu-i.txt')
    addTweakDir('MainMenuTweaks', true)
  }
  if (user.options.includes(16)) {
    addTweak('16_blnkframe-i.txt')
  }
  if (user.options.includes(12)) {
    addTweak('12_diag-i.txt')
    addTweakDir('test_mode', true)
  }
  // Off Screen Background
  if (user.mainOps.includes(10) || user.mainOps.includes(110)) {
    var offBG = user.mainOps.includes(10) ? `${varDir}/OffScreenBackground.png` : path.resolve(approot, '../background-images/default/OffScreenBackground.png')
    var inStrOff = fs.createReadStream(offBG)
    inStrOff.on('error', (err) => {
      aioLog('ERROR: No Off-Screen Background Chosen... ', err)
    })
    inStrOff.on('open', () => {
      addTweak(`00_offbackground-${user.mainOps.includes(10) ? 'i' : 'u'}.txt`)
      var outOff = fs.createWriteStream(`${tmpdir}/config/OffScreenBackground.png`, { flags: 'w' })
      outOff.on('close', () => {
        aioLog('Off Screen Background Copy Successful!')
      })
      outOff.on('error', (err) => {
        aioLog('ERROR: Copy Off Screen Background Failed!', err)
      })
      inStrOff.pipe(outOff)
    })
  }
  // Add chosen background
  if (user.mainOps.includes(2)) {
    var inStrbg = fs.createReadStream(`${getBackground}`)
    inStrbg.on('error', (err) => {
      aioLog('ERROR: No Background Chosen...', err)
    })
    inStrbg.on('open', () => {
      var out = fs.createWriteStream(`${tmpdir}/config/background.png`, { flags: 'w' })
      out.on('close', () => {
        aioLog('Background Copy Successful!')
      })
      out.on('error', (err) => {
        aioLog('Background Copy Failed!', err)
      })
      inStrbg.pipe(out)
    })
    if (user.mainOps.includes(6)) {
      addTweak('00_bgrotator-i.txt')
    }
    addTweak('00_background.txt')
  }
  if (user.mainOps.includes(5)) {
    addTweak('00_sd-cid.txt')
    addTweakDir('get_sd_cid', true)
  }
  /* if (user.multictrlbtns) {
    addTweak('00_multicontroller-i.txt')
    addTweakDir('multicontroller', true)
  } */
  if (user.options.includes(19) || user.options.includes(17) || user.options.includes(25) || user.options.includes(27) || user.mzdmeter.inst || user.options.includes(119) || user.options.includes(117) || user.options.includes(125) || user.options.includes(127) || user.options.includes(128)) {
    addTweakDir('bin', true)
    if (user.options.includes(19) || user.options.includes(17) || user.options.includes(25) || user.options.includes(27) || user.mzdmeter.inst) {
      addTweakDir('jci', true)
      if (!user.options.includes(2) && !user.options.includes(9)) {
        addTweak('00_59patch.txt')
      }
    }
  }
  if (user.options.some((x) => { return x > 100 })) {
    twkdir = '/config_org/'
    fs.mkdirSync(`${tmpdir}${twkdir}`, { recursive: true })
    if (!fs.existsSync(`${tmpdir}${twkdir}/v70`)) {
      fs.mkdirSync(`${tmpdir}${twkdir}/v70`, { recursive: true })
      copydir(`${builddir}${twkdir}/v70`, `${tmpdir}${twkdir}/v70`, (err) => {
        (err) ? aioLog(`File Copy Error:`, `${err}`) : aioLog(`Copied v70 Fallback Files`)
      })
    }
  }
  // Swapfile tweak has to be last
  if (user.options.includes(18)) {
    copySwapfile = true
    if (user.swapOps.mount) {
      swapdest = '/config/swapfile/'
      addTweak('18_swapfile-i.txt')
    }
  }
  // Self Destruct mode so you dont need to remove the USB drive
  if (user.destruct || copySwapfile) {
    addTweak('99_self-destruct.txt')
  }
  // Add root files to tmp and write tweaks.sh
  addRootFiles(user.dataDump)
  setTimeout(() => {
    // Finish with the end script
    addTweak(user.options.includes(11) ? '00_factory-reset-end.txt' : '00_end.txt')
    writeTweaksFile()
  }, 2000)
}
// Wraps the tweaks added by addTweaks so tweaks.sh skips them on v74+, where they have not been tested
function addUntestedOnV74 (name, addTweaks) {
  addWithCheck(`install_allowed "${name}"`, addTweaks)
}
// Wraps the tweaks added by addTweaks so they only run when a check function in 00_start.txt allows it
function addWithCheck (check, addTweaks) {
  const guard = `${varDir}/check-${check.replace(/\W+/g, '-').toLowerCase()}.txt`
  fs.writeFileSync(guard, `if ${check}\nthen\n`)
  tweaks2write.push(guard)
  addTweaks()
  fs.writeFileSync(`${varDir}/check-end.txt`, 'fi\n')
  tweaks2write.push(`${varDir}/check-end.txt`)
}
// function to add each tweak to the array
function addTweak (twk) {
  tweaks2write.push(`${builddir}${twk}`)
  twk = twk.substr(3)
  twk = twk.replace('.txt', '')
  twk = twk.replace('-i', ' Install ')
  twk = twk.replace('-u', ' Uninstall ')
  twk = twk.charAt(0).toUpperCase() + twk.slice(1)
  aioLog(`${twk} added successfully.`)
}

function writeTweaksFile () {
  // appendFiles skips missing files, a tweak would silently be left out
  const missing = tweaks2write.filter((file) => file.startsWith(builddir) && !fs.existsSync(file))
  if (missing.length) {
    aioLog('Tweak files are missing, reinstall the app', missing.join(', '))
    return
  }
  // write stream writes tweaks.txt
  var tweaks = fs.createWriteStream(`${tmpdir}/tweaks.txt`)
  // file appender function is given the array and piped to the write stream
  appendFiles(tweaks2write).pipe(tweaks)
  tweaks.on('close', convert2LF)
}

function langVar (id) {
  switch (id) {
    case 0: return 'EN'
    case 1: return 'DE'
    case 2: return 'PL'
    case 3: return 'SL'
    case 4: return 'EN'
    case 5: return 'TK'
    case 6: return 'FR'
    case 7: return 'IT'
    case 8: return 'NL'
    default: return 'EN'
  }
}

function writeSpeedoConfigFile (user) {
  fs.mkdirSync(`${tmpdir}/config/speedometer/jci/gui/apps/_speedometer/js/`, { recursive: true })
  /* TODO: GENERATE SPEEDOMETER STARTUP VARIABLES RATHER THAN CHANGING AT INSTALL TIME
  var spdStartup = `// speedometer-startup.js\n// Generated By AIO v${app.getVersion()}\n`
  spdStartup += `var enableSmallSbSpeedo = ${user.speedoOps.sml !== 22};\n`
  spdStartup += `var isMPH = ${user.speedoOps.xph == 11};\n`
  spdStartup += `var language = ''${langvar(user.speedoOps.language)}';\n`
  spdStartup += `var fuelEffunit_kml = ${user.speedoOps.fuelEffunit_kml};\n`
  spdStartup += `var black_background_opacity = ${user.speedoOps.black_background_opacity};\n`
  spdStartup += `var original_background_image = ${user.speedoOps.original_background_image};\n`
  spdStartup += `var startAnalog = ${user.speedoOps.startAnalog};\n`
  spdStartup += `var barSpeedometerMod = ${user.speedoOps.barSpeedometerMod};\n`
  spdStartup += `var speedMod = ${user.speedoOps.speedMod};\n`
  spdStartup += `var engineSpeedBar = ${user.speedoOps.engineSpeedBar};\n`
  spdStartup += `var hideSpeedBar = ${user.speedoOps.hideSpeedBar};\n`
  spdStartup += `var tempIsF = ${user.speedoOps.tempIsF};\n`
  spdStartup += `var speedAnimation = ${user.speedoOps.speedAnimation};\n`
  spdStartup += `var analogColor = ${user.speedoOps.analogColor};\n`
  spdStartup += `var speedometerTheme = ${user.speedoOps.speedometerTheme};\n`
  spdStartup += `var sbFuelBar = ${user.speedoOps.sbFuelBar};\n`
  spdStartup += `var sbfbPos = '${user.speedoOps.sbfbPos}';\n`
  spdStartup += `var SbMain = '${user.speedoOps.SbMain}';\n`
  spdStartup += `var SbVal1 = '${user.speedoOps.SbVal1}';\n`
  spdStartup += `var SbVal2 = '${user.speedoOps.SbVal2}';\n`
  fs.writeFileSync(`${varDir}/startupvars.js`, spdStartup)
  var config = fs.createWriteStream(`${tmpdir}/config/speedometer/jci/gui/apps/_speedometer/js/speedometer-startup.js`)
  appendFiles(speedoConfig).pipe(config)
  config.on('close', () => { console.log("speedometer-startup.js written successfully!") })
*/
  var JSobj = `var spdBottomRows = ${user.spdExtra.barSpeedoRows}; //Number of Bottom Rows\n`
  JSobj += 'var spdTbl = {\n'
  for (var val in user.spdValues) {
    if (`${user.spdValues[val].pos}` !== null) {
      JSobj += `\t${user.spdValues[val].elmnt}: [${user.spdValues[val].pos}], //${user.spdValues[val].label}\n`
    }
  }
  JSobj += '}\n'
  JSobj += 'var classicSpeedoTmplt = '
  JSobj += JSON.stringify(user.classicSpeed, null, '\t') + '\n'
  fs.writeFileSync(`${varDir}/spdConf.txt`, JSobj)
  var speedoConfig = []
  speedoConfig.push(`${builddir}/config/speedometer_config/config-start.js`)
  speedoConfig.push(`${varDir}/spdConf.txt`)
  speedoConfig.push(`${builddir}/config/speedometer_config/config-end.js`)
  var config = fs.createWriteStream(`${tmpdir}/config/speedometer/speedometer-config.js`)
  appendFiles(speedoConfig).pipe(config)
  config.on('close', () => {
    // console.log("speedometer-config.js written successfully!")
  })
  fs.writeFileSync(`${tmpdir}/config/speedometer/speedometer-controls.js`, `var spdBtn = ${JSON.stringify(user.multictrl, null, '\t')}`)
  var barColorFile = barColorHeader
  for (var bt in user.barThemeColors) {
    var num = user.barThemeColors[bt].num
    barColorFile += `/* Theme #${num} */\n`
    barColorFile += `#speedBarContainer.theme${num} #vehdataMainDiv fieldset div, #speedBarContainer.theme${num} #vehdataMainDiv [class*="vehDataMain"].pos0 div {\n`
    barColorFile += `\tcolor: ${user.barThemeColors[bt].main};\n}\n`
    barColorFile += `#speedBarContainer.theme${num} #vehdataMainDiv [class*="vehDataMain"].pos0 legend .spunit span, #speedBarContainer.theme${num} #vehdataMainDiv fieldset {\n`
    barColorFile += `\tcolor: ${user.barThemeColors[bt].secondary};\n`
    barColorFile += `\tborder-color: ${user.barThemeColors[bt].border};\n}\n`
  }
  fs.writeFileSync(`${tmpdir}/config/speedometer/barThemes.css`, barColorFile)
}

function tweakVariables (user) {
  fs.mkdirSync(`${varDir}`, { recursive: true })
  var bak = `KEEPBKUPS=` + (user.backups.org ? `1\n` : `0\n`)
  bak += `TESTBKUPS=` + (user.backups.test ? `1\n` : `0\n`)
  bak += `SKIPCONFIRM=` + (user.backups.skipconfirm ? `1\n` : `0\n`)
  bak += `ALLOW_UNTESTED=` + (user.allowUntested ? `1\n` : `0\n`)
  bak += `APPS2RESOURCES=` + (user.backups.apps2resources ? `1\n` : `0\n`)
  bak += (user.mainOps.includes(1) ? `ZIPBACKUP=` + (user.zipbackup ? `1\n` : `0\n`) : '')
  bak += (user.mainOps.includes(4) || user.options.includes(21) ? `FORCESSH=` + (user.forcessh ? `1\n` : `0\n`) : '')
  fs.writeFileSync(`${varDir}/backups.txt`, bak)
  tweaks2write.push(`${varDir}/backups.txt`)
  if (user.restore.full) {
    bak = `DEL_BAKUPS=`
    bak += (user.restore.delBackups) ? `1\n` : `0\n`
    fs.writeFileSync(`${varDir}/restore.txt`, bak)
    tweaks2write.push(`${varDir}/restore.txt`)
  }
  if (user.mainOps.includes(6)) {
    tweaks2write.push(`${varDir}/bg-rotator.txt`)
  }
  if (user.mainOps.includes(3)) {
    switch (user.colors) {
      case 0: themeColor = 'Red'; break
      case 1: themeColor = 'Blue'; break
      case 2: themeColor = 'Green'; break
      case 3: themeColor = 'Silver'; break
      case 4: themeColor = 'Pink'; break
      case 5: themeColor = 'Purple'; break
      case 6: themeColor = 'Orange'; break
      case 7: themeColor = 'Yellow'; break
      case 8: themeColor = 'SmoothRed'; break
      case 9: themeColor = 'SmoothAzure'; break
      case 10: themeColor = 'SmoothViolet'; break
      case 11: themeColor = 'carOS'; break
      case 12: themeColor = 'StormTroopers'; break
      case 13: themeColor = 'Poker'; break
      case 14: themeColor = 'Mazda'; break
      case 15: themeColor = 'Floating'; break
      case 16: themeColor = 'X-Men'; break
      case 17: themeColor = 'Custom'; break
      default: themeColor = 'Red'
    }
  }
  if (user.options.includes(13)) {
    var bootAnimations = `BOOTLOGO1=${user.boot.logo1}\n`
    bootAnimations += `BOOTLOGO2=${user.boot.logo2}\n`
    bootAnimations += `BOOTLOGO3=${user.boot.logo3}\n`
    fs.writeFileSync(`${varDir}/bootlogo.txt`, bootAnimations)
    tweaks2write.push(`${varDir}/bootlogo.txt`)
  }
  if (user.mainOps.includes(3)) {
    fs.writeFileSync(`${varDir}/color.txt`, `COLORTHEME=${themeColor}\n`)
    tweaks2write.push(`${varDir}/color.txt`)
  }
  if (user.options.includes(1)) {
    var tchscrn = `KEEP_SPEED_RESTRICT=`
    tchscrn += (user.keepSpeedRestrict) ? `1\n` : `0\n`
    tchscrn += `ENABLE_DVD=`
    tchscrn += (user.enableDVD) ? `1\n` : `0\n`
    fs.writeFileSync(`${varDir}/touchscreen.txt`, tchscrn)
    tweaks2write.push(`${varDir}/touchscreen.txt`)
  }
  if (user.mainOps.includes(8)) {
    var mmenu = `UI_STYLE_ELLIPSE=`
    mmenu += (user.uistyle.ellipse) ? `1\n` : `0\n`
    mmenu += `UI_STYLE_MINICOINS=`
    mmenu += (user.uistyle.minicoins) ? `1\n` : `0\n`
    mmenu += `UI_STYLE_MINIFOCUS=`
    mmenu += (user.uistyle.minifocus) ? `1\n` : `0\n`
    mmenu += `UI_STYLE_NOGLOW=`
    mmenu += (user.uistyle.hideglow) ? `1\n` : `0\n`
    mmenu += `UI_STYLE_ALTLAYOUT=${user.uistyle.layout}\n`
    mmenu += `UI_STYLE_MAIN3D=${user.uistyle.mainlabel}\n`
    mmenu += `UI_STYLE_LABELCOLOR=${user.uistyle.labelcolor}\n`
    fs.writeFileSync(`${varDir}/mainmenu.txt`, mmenu)
    tweaks2write.push(`${varDir}/mainmenu.txt`)
  }
  if (user.mainOps.includes(9)) {
    var ui = `UI_STYLE_BODY=${user.uistyle.body}\n`
    ui += `UI_STYLE_LIST=${user.uistyle.listitem}\n`
    ui += `UI_STYLE_DISABLED=${user.uistyle.listitemdisabled}\n`
    ui += `UI_STYLE_TITLE=${user.uistyle.title}\n`
    ui += `UI_STYLE_RADIO=${user.uistyle.radio}\n`
    ui += `UI_STYLE_SHADOW=`
    ui += (user.uistyle.shadow) ? `"text-shadow: 2px 2px .5px #000;"\n` : `\n`
    fs.writeFileSync(`${varDir}/uistyle.txt`, ui)
    tweaks2write.push(`${varDir}/uistyle.txt`)
  }
  if (user.options.includes(14)) {
    var noalbmart = `NOALBM=`
    noalbmart += (user.uistyle.noalbm) ? `1\n` : `0\n`
    noalbmart += `FULLTITLES=`
    noalbmart += (user.uistyle.fulltitles) ? `1\n` : `0\n`
    fs.writeFileSync(`${varDir}/bgralbmart.txt`, noalbmart)
    tweaks2write.push(`${varDir}/bgralbmart.txt`)
  }
  if (user.options.includes(15)) {
    var transbg = `NO_BTN_BG=`
    transbg += (user.uistyle.nobtnbg) ? `1\n` : `0\n`
    transbg += `NO_NP_BG=`
    transbg += (user.uistyle.nonpbg) ? `1\n` : `0\n`
    transbg += `NO_LIST_BG=`
    transbg += (user.uistyle.nolistbg) ? `1\n` : `0\n`
    transbg += `NO_CALL_BG=`
    transbg += (user.uistyle.nocallbg) ? `1\n` : `0\n`
    transbg += `NO_TEXT_BG=`
    transbg += (user.uistyle.notextbg) ? `1\n` : `0\n`
    fs.writeFileSync(`${varDir}/removebgs.txt`, transbg)
    tweaks2write.push(`${varDir}/removebgs.txt`)
  }
  if (user.options.includes(20)) {
    var dateFormat = user.d2sbOps - 1
    var sc = `DATE_FORMAT=${dateFormat}\n`
    sc += `STATUS_BAR_APP=${user.statusbar.app}\n`
    sc += `STATUS_BAR_CLOCK=${user.statusbar.clock}\n`
    sc += `STATUS_BAR_NOTIF=${user.statusbar.notif}\n`
    sc += `STATUS_BAR_OPACITY=${user.statusbar.opacity}\n`
    sc += (user.statusbar.main) ? `STATUS_BAR_CTRL="background-image: none;"\nSBN_CTRL="background-image: none;"\n` : `STATUS_BAR_CTRL="background-image: url('../images/StatusBarBg.png');"\nSBN_CTRL=\n`
    fs.writeFileSync(`${varDir}/statusbar-color.txt`, sc)
    tweaks2write.push(`${varDir}/statusbar-color.txt`)
  }
  if (user.options.includes(22)) {
    fs.writeFileSync(`${varDir}/fuel-consumption.txt`, `FUEL_CONS_UNIT=${user.fuelOps}\n`)
    tweaks2write.push(`${varDir}/fuel-consumption.txt`)
  }
  if (user.options.includes(17)) {
    var vpops = `VP_SHUFFLE=${user.vpOps.shuffle}\n`
    vpops += `VP_REPEAT=${user.vpOps.repeat}\n`
    vpops += `VP_FULLSCRN=${user.vpOps.fullscreen}\n`
    vpops += `VP_V4LSINK=${user.vpOps.v4lsink}\n`
    fs.writeFileSync(`${varDir}/vpops.txt`, vpops)
    tweaks2write.push(`${varDir}/vpops.txt`)
  }
  if (user.options.includes(19)) {
    var sops = `OPACITY=`
    sops += (user.speedoOps.bg.id === 30) ? `${user.speedoOps.opac}\n` : `0\n`
    sops += `SPEEDCOLOR=`
    sops += (user.speedoOps.color !== null) ? `${user.speedoOps.color}\n` : `0\n`
    sops += `SPD_BAR_RPM=`
    sops += (user.spdExtra.engineSpeedBar) ? `1\n` : `0\n`
    sops += `SPD_BAR_HIDE=`
    sops += (user.spdExtra.hideSpeedBar) ? `1\n` : `0\n`
    sops += `SPD_COUNTER=`
    sops += (user.spdExtra.speedAnimation) ? `1\n` : `0\n`
    sops += `HIDE_SPEEDO_SBN=`
    sops += (user.spdExtra.hidespeedosbn) ? `1\n` : `0\n`
    sops += `SPD_XTRA_FUEL_SUFF=${user.spdExtra.fuelGaugeValueSuffix}\n`
    sops += `SPD_XTRA_FUEL_FACT=${user.spdExtra.fuelGaugeFactor}\n`
    sops += (user.speedoOps.sbmain !== undefined) ? `SBMAIN=${user.speedoOps.sbmain}\n` : `\n`
    sops += (user.speedoOps.sbval1 !== undefined) ? `SBVAL1=${user.speedoOps.sbval1}\n` : `\n`
    sops += (user.speedoOps.sbval2 !== undefined) ? `SBVAL2=${user.speedoOps.sbval2}\n` : `\n`
    sops += (user.speedoOps.sbfuel !== undefined) ? `SBFBPOS=${user.speedoOps.sbfuel}\n` : `\n`
    sops += `SBUNIT=speedUnit\n`
    sops += `BTSTART=${user.spdExtra.barThemeStart}\n`
    sops += `SBINT=${user.speedoOps.sbint * 1000}\n`
    for (var fb in user.fuelBarColors) {
      sops += `${user.fuelBarColors[fb].bashVar}="${user.fuelBarColors[fb].colorVal}"\n`
      // console.log(`${user.fuelBarColors[fb].bashVar}="${user.fuelBarColors[fb].colorVal}"`);
    }
    fs.writeFileSync(`${varDir}/bgopacity.txt`, sops)
    tweaks2write.push(`${varDir}/bgopacity.txt`)
  }
  if (user.options.includes(26)) {
    fs.writeFileSync(`${varDir}/gracenote.txt`, `GRACENOTE="${user.gracenoteText}"`)
    tweaks2write.push(`${varDir}/gracenote.txt`)
  }
}

function convert2LF () {
  /* For now the files are pre converted, but this needs to stay in just in case EOL format changes.*********** */
  convertToLF(`${tmpdir}/tweaks.txt`, function (err, endingType) {
    if (err) {
      aioLog(err, 'LF Convert Error')
    } else if (endingType === 'NA') {
      aioLog(`LF Convert Error`, `EOL => ${endingType} (Format should be: LF)`)
    } else if (endingType === 'LF') {
      aioLog(`EOL => ${endingType}`)
    } else {
      aioLog(`LF Convert Error`, `EOL => ${endingType} (Format should be: LF)`)
    }
    // Rename tweaks.txt to tweaks.sh
    fs.renameSync(`${tmpdir}/tweaks.txt`, `${tmpdir}/${tweaksFileName}.sh`)
    aioLog(`Writing ${tweaksFileName}.sh`)
    if (`${tweaksFileName}` === 'run') {
      // Started by the autorun script in the car
      for (const file of ['jci-autoupdate', 'cmu_dataretrieval.up', 'dataRetrieval_config.txt']) fs.rmSync(`${tmpdir}/${file}`, { force: true })
    }
    opsComplete = true
    setTimeout(() => {
      if (filesComplete) {
        printAIOlog()
      }
    }, 5000)
  })
}
// Function for copying tweak folders
function addTweakDir (twk, inst, cback) {
  var cbackArgs = []
  for (var i = 0; i < arguments.length; i++) {
    if (i > 2) {
      cbackArgs.push(arguments[i])
    }
  }
  filesComplete = false
  aioLog(`Copying ${twk} files...`)
  fileCount++
  var twkdir = '/config/'
  if (!inst) {
    twkdir = '/config_org/'
    fs.mkdirSync(`${tmpdir}${twkdir}`, { recursive: true })
  }
  try {
    if (!fs.existsSync(`${tmpdir}${twkdir}${twk}`)) {
      fs.mkdirSync(`${tmpdir}${twkdir}${twk}`, { recursive: true })
    }
    // Above creates, below copies to tmp
    copydir(`${builddir}${twkdir}${twk}`, `${tmpdir}${twkdir}${twk}`, (err) => {
      if (err) {
        return aioLog(`File Copy Error: ${twk}-${err}`, `${err}-${twk}`)
      }
      aioLog(`Files for ${twk} copied successfully!`)
      if (typeof cback === 'function') {
        cback(cbackArgs[0] || null, cbackArgs[1] || null, cbackArgs[2] || null)
      }
      fileCount--
      if (fileCount === 0) {
        setTimeout(() => {
          if (fileCount === 0) {
            filesComplete = true
          }
          if (opsComplete) {
            printAIOlog()
          }
        }, 5000)
      }
    })
  } catch (e) {
    aioLog(e, e)
  }
}
// Function copys root files
function addRootFiles (dataDump) {
  try {
    copydir(`${approot}/files/tweaks/root`, `${tmpdir}`, (err) => {
      if (err) {
        aioLog('ERROR COPYING ROOT FILES', err)
      } else {
        if (dataDump) {
          copydir(`${tmpdir}/data`, `${tmpdir}`, (err) => {
            if (err) { aioLog('ERROR COPYING ROOT FILES', err) } else {
              removePath(`${tmpdir}/data`)
              aioLog('Root files copied successfully!')
            }
          })
        } else {
          removePath(`${tmpdir}/data`)
          aioLog('Root files copied successfully!')
        }
      }
    })
  } catch (e) {
    aioLog(e, e)
  }
}

function aioLog (logMsg, err) {
  if (keeplog) {
    AIO_LOG += `- ${logMsg}\n`
  }
  buildPanel.log(logMsg)
  if (err) {
    AIO_LOG_HTML += `<li style='font-weight:600;color:red'>${escapeHTML(err)}</li><li style='font-weight:600;color:red'>${escapeHTML(logMsg)}</li>\n`
    errFlag = true
    buildPanel.error(logMsg, err)
    printAIOlog()
  } else if (keeplog) {
    AIO_LOG_HTML += `<li style='color:#004c00'> ${escapeHTML(logMsg)}</li>\n`
  }
}

function escapeHTML (text) {
  return String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

/**
 * How this build gets started in the car:
 * 'launcher' - firmware 59.00.502 and newer, the .up file name starts it
 * 'package'  - older firmware runs tweaks.sh through cmu_dataretrieval.up
 * 'autorun'  - run.sh, needs the autorun script in the car
 * 'serial'   - files to copy over a serial connection
 */
function startMethod (user) {
  if (user.autorun.serial) return 'serial'
  if (user.runsh && !user.autorun.installer && !user.autorun.usbmods && !user.casdk.inst && !user.casdk.uninst && !hasAndroidAuto(user)) return 'autorun'
  const { locked } = firmwares.byId(user.firmware) || { locked: true }
  if (locked) return 'launcher'
  return user.autorun.usbmods ? 'autorun' : 'package'
}

/** Does the Wireless Android Auto Mod go on the drive? To install or to uninstall it, its own menu in the car does both */
function hasAndroidAuto (user) {
  const { inst, uninst } = user.androidAuto || {}
  return !!(inst || uninst) && !user.restore.full && !user.autorun.installer && !user.autorun.usbmods && !user.casdk.inst && !user.casdk.uninst &&
    firmwares.tweakStatus('androidAuto', firmwares.byId(user.firmware)) !== 'unavailable'
}

// Prints out the log
function printAIOlog () {
  if (errFlag) {
    saveLogs(() => buildPanel.failed())
  } else if (filesComplete && opsComplete) {
    filesComplete = false
    opsComplete = false
    finishBuild().then(() => saveLogs(() => buildPanel.built(tmpdir, startMethod(userOps))), (err) => aioLog('Could not finish the build', err))
  }
}

async function finishBuild () {
  if (startMethod(userOps) === 'launcher') {
    await launcher.addLauncher(tmpdir, `${builddir}/aio-start.sh`)
    aioLog('Added the launcher, the car starts the installer itself')
  }
  if (hasAndroidAuto(userOps)) {
    const { inst, settings, sshKey } = userOps.androidAuto
    await androidAuto.addMod(androidAutoDir, tmpdir, inst ? settings : {}, sshKey)
    aioLog(`Added the Wireless Android Auto Mod ${androidAuto.RELEASE.version}`)
  }
  if (copySwapfile) {
    aioLog('Unzipping the 1 GB swap file, this takes a while...')
    await new Promise((resolve, reject) => {
      const dest = path.join(tmpdir, swapdest)
      fs.mkdirSync(dest, { recursive: true })
      extract(`${builddir}/config/swapfile/swapfile.zip`, { dir: dest }, (err) => err ? reject(err) : resolve())
    })
    copySwapfile = false
  }
}

function saveLogs (done) {
  if (!keeplog) return done()
  fs.writeFile(`${tmpdir}/${logFileName}.md`, AIO_LOG, (err) => {
    if (err) { console.warn(`AIO log could not be saved: ${err}`) }
    fs.writeFile(logFile, AIO_LOG_HTML, (err) => {
      if (err) { console.warn(`HTML log could not be saved: ${err}`) }
      done()
    })
  })
}

function appendAIOlog (logMsg) {
  if (!keeplog) return
  const warn = (err) => { if (err) console.warn(err) }
  fs.appendFile(logFile, `<li>${escapeHTML(logMsg)}</li>\n`, warn)
  if (fs.existsSync(tmpdir)) fs.appendFile(path.join(tmpdir, `${logFileName}.md`), `- ${logMsg}\n`, warn)
}

function saveInstallerOps (user) {
  settings.set('keepBackups', user.backups.org)
  settings.set('testBackups', user.backups.test)
  settings.set('skipConfirm', user.backups.skipconfirm)
  settings.set('apps2resources', user.backups.apps2resources)
}

function casdkAppOptions (apps, inst) {
  var casdkapps = `APPSIMPLEDASHBOARD=`
  casdkapps += (apps.simpledashboard) ? `1\n` : `0\n`
  casdkapps += `APPGPSSPEED=`
  casdkapps += (apps.gpsspeed) ? `1\n` : `0\n`
  casdkapps += `APPMULTIDASH=`
  casdkapps += (apps.multidash) ? `1\n` : `0\n`
  casdkapps += `APPVDD=`
  casdkapps += (apps.vdd) ? `1\n` : `0\n`
  casdkapps += `APPDEVTOOLS=`
  casdkapps += (apps.devtools) ? `1\n` : `0\n`
  casdkapps += `APPTERMINAL=`
  casdkapps += (apps.terminal) ? `1\n` : `0\n`
  casdkapps += `APPBG=`
  casdkapps += (apps.background) ? `1\n` : `0\n`
  casdkapps += `APPTETRIS=`
  casdkapps += (apps.tetris) ? `1\n` : `0\n`
  casdkapps += `APPBREAKOUT=`
  casdkapps += (apps.breakout) ? `1\n` : `0\n`
  casdkapps += `APPSNAKE=`
  casdkapps += (apps.snake) ? `1\n` : `0\n`
  casdkapps += `APPCLOCK=`
  casdkapps += (apps.clock) ? `1\n` : `0\n`
  casdkapps += `APPSIMPLESPEEDO=`
  casdkapps += (apps.simplespeedo) ? `1\n` : `0\n`
  casdkapps += `CASDK_SD=`
  casdkapps += (apps.sdcard) ? `1\n` : `0\n`
  if (inst) {
    fs.mkdirSync(`${tmpdir}/casdk/apps`, { recursive: true })
    addCASDKapp(apps.simpledashboard, 'simpledashboard')
    addCASDKapp(apps.gpsspeed, 'gpsspeed')
    addCASDKapp(apps.multidash, 'multidash')
    addCASDKapp(apps.vdd, 'vdd')
    addCASDKapp(apps.devtools, 'devtools')
    addCASDKapp(apps.terminal, 'terminal')
    addCASDKapp(apps.background, 'background')
    addCASDKapp(apps.tetris, 'tetris')
    addCASDKapp(apps.breakout, 'breakout')
    addCASDKapp(apps.snake, 'snake')
    addCASDKapp(apps.clock, 'clock')
    addCASDKapp(apps.simplespeedo, 'simplespeedo')
  }
  fs.writeFileSync(`${varDir}/casdkapps.txt`, casdkapps)
  tweaks2write.push(`${varDir}/casdkapps.txt`)
}

function addCASDKapp (add, app) {
  if (add) {
    copydir(`${builddir}casdk/apps/app.${app}`, `${tmpdir}/casdk/apps/app.${app}`, (err) => {
      if (err) {
        aioLog(`File Copy Error: ${app}: ${err}`, err.message)
        return
      }
      aioLog(`Files for ${app} copied successfully!`)
    })
  }
}

function buildCASDK (user, apps) {
  addRootFiles()
  casdkAppOptions(apps, user.casdk.inst)
  if (user.casdk.inst) {
    fs.mkdirSync(`${tmpdir}/casdk/`, { recursive: true })
    addUntestedOnV74('CASDK', () => {
      if (!user.casdkAppsOnly) {
        tweaks2write.push(`${builddir}00__casdk-i.txt`)
        tweaks2write.push(`${builddir}00_storage-i.txt`)
        if (user.casdk.region === 'eu') {
          fs.writeFileSync(`${varDir}/casdkreg.txt`, `sed -i "s/'na'/'eu'/g" /jci/gui/apps/custom/runtime/runtime.js && log_message "===                      Region Changed to EU                         ==="`)
        } else {
          fs.writeFileSync(`${varDir}/casdkreg.txt`, `sed -i "s/'eu'/'na'/g" /jci/gui/apps/custom/runtime/runtime.js && log_message "===                      Region Changed to NA                         ==="`)
        }
        tweaks2write.push(`${varDir}/casdkreg.txt`)
      }
      tweaks2write.push(`${builddir}00__casdkapps-i.txt`)
    })
    copydir(`${builddir}casdk`, `${tmpdir}/casdk`, function (stat, filepath, filename) {
      if (filepath.includes(`apps`)) {
        return false
      }
      return true
    }, (err) => {
      if (err) {
        aioLog(`File Copy Error: ${err}`, err.message)
        return
      }
      aioLog(`Files for CASDK copied successfully!`)
    })
  } else if (user.casdk.uninst) {
    tweaks2write.push(user.casdkAppsOnly ? `${builddir}00__casdkapps-u.txt` : `${builddir}00__casdk-u.txt`)
  } else {
    aioLog('Nothing to build', 'Choose to install or to uninstall CASDK')
    return
  }
  writeTweaksFile()
}

function fullSystemRestore (user) {
  addRootFiles()
  tweaks2write.push(`${builddir}00___fullRestore.sh`)
  if (fs.existsSync(`${colordir}/Red/jci.zip`)) {
    fs.mkdirSync(`${tmpdir}/config/color-schemes/Red`, { recursive: true })
    aioLog(`Unzipping Red color theme folder`)
    extract(`${colordir}/Red/jci.zip`, { dir: `${tmpdir}/config/color-schemes/Red` }, (err) => {
      if (err) {
        aioLog(err, err)
      } else {
        aioLog(`Red Color Scheme Added Successfully`)
      }
    })
  }
  copydir(`${builddir}config_org`, `${tmpdir}/config_org`, (err) => {
    if (err) {
      aioLog(`File Copy Error: ${err}`, err.message)
      return
    }
    aioLog(`Uninstall files copied successfully!`)
  })
  writeTweaksFile()
}

function buildAutorunInstaller (user) {
  if (user.autorun.serial) {
    tmpdir = `${tmpdir}/XX`
    try {
      fs.mkdirSync(`${tmpdir}`, { recursive: true })
    } catch (e) {
      aioLog(`ERROR CREATING ${tmpdir}`, e)
    }
  }
  copydir(`${approot}/files/tweaks/cmu-autorun/installer`, `${tmpdir}`, (err) => {
    if (err) {
      aioLog('ERROR COPYING AUTORUN FILES', err)
    } else {
      if (user.autorun.id7recovery || user.autorun.serial) {
        copydir(`${approot}/files/tweaks/cmu-autorun/sdcard/recovery`, `${tmpdir}`, (err) => {
          if (err) {
            aioLog('ERROR COPYING ID7RECOVERY FILES', err)
          } else {
            removeMatching(tmpdir, '**/*.md')
            removeMatching(tmpdir, '02-*/*.txt')
            if (user.autorun.serial) {
              fs.unlinkSync(`${tmpdir}/tweaks.sh`)
            } else {
              fs.unlinkSync(`${tmpdir}/run.sh`)
              if (!user.backups.skipconfirm) {
                replaceInFile(`${tmpdir}/tweaks.sh`, '# confirmation ', '')
              }
            }
            aioLog('ID7_recovery Pack Copied Successfully!')
            addWifiAP(user)
          }
        })
      } else {
        aioLog('Autorun Installer/Uninstaller Copied Successfully!')
        addWifiAP(user)
      }
    }
  })
}

async function addWifiAP (user) {
  const copy = (dir) => copyModule(`${approot}/files/tweaks/cmu-autorun/sdcard/${dir}`, tmpdir)
  try {
    if (user.autorun.autoADB || user.autorun.autoWIFI) {
      await copy('recovery-extra')
      if (!user.autorun.autoADB) {
        removeMatching(tmpdir, '*-start-adb')
        removePath(`${tmpdir}/adb`)
      }
      if (!user.autorun.autoWIFI || !await askWifiConfig()) {
        removeMatching(tmpdir, '*-start-wifiAP')
      }
    }
    if (user.autorun.dryrun && !user.autorun.serial) await copy('dryrun')
    if (user.autorun.serial) {
      for (const pattern of ['jci-autoupdate', '*.temp', '*.txt', '*.md', '*.up', '*.sh']) removeMatching(tmpdir, pattern)
    }
  } catch (e) {
    aioLog('Could not add the autorun files', e)
    return
  }
  filesComplete = true
  opsComplete = true
  printAIOlog()
}

// Asks for the name and password of the WiFi access point. Resolves to false when they were not entered.
function askWifiConfig () {
  const wificonfig = '# This is your wifiAP.config file\nexport NETWORK_WIFI_SSID=YourSSID\nexport NETWORK_WIFI_PASSWORD=YourSSIDpassword\n'
  return new Promise((resolve) => {
    bootbox.prompt({
      title: "Replace <em>YourSSID</em> and <em>YourSSIDpassword</em> with a name and password for the car's WiFi",
      inputType: 'textarea',
      className: 'wifiSSIDprompt',
      value: wificonfig,
      callback: (result) => {
        if (result === null || /YourSSID/i.test(result)) {
          aioLog('WiFi AP left out, the name and password were not changed')
          resolve(false)
          return
        }
        fs.writeFileSync(`${tmpdir}/02-start-wifiAP/wifiAP.config`, result + '\n')
        resolve(true)
      }
    })
  })
}

function copyModule (from, to) {
  return new Promise((resolve, reject) => copydir(from, to, (err) => err ? reject(err) : resolve()))
}

/* ********************************************************************** *\
|*  UNIFIED USB MOD INSTALLER                                             *|
|*  Assembles the cmu-autorun "sdcard" master-run payload (run.sh +       *|
|*  autorun.conf + the selected mod modules) so the user ticks the mods   *|
|*  they want - wireless Android Auto, Ethernet SSH, Wi-Fi AP SSH, etc. - *|
|*  and installs them all from a single USB drive.                        *|
\* ********************************************************************** */
function buildUsbModInstaller (user) {
  var m = user.usbmods || {}
  var sdcard = `${approot}/files/tweaks/cmu-autorun/sdcard`
  /* module -> folder map; only the selected ones are copied to the drive */
  var modules = [
    { on: m.aa, dir: 'headunit' },
    { on: m.sshEth, dir: 'ethernet-ssh' },
    { on: m.sshWifi, dir: 'temporary-ssh-access' },
    { on: m.wifiAP, dir: 'WifiAP-toggle' },
    { on: m.adb, dir: 'adb' },
    { on: m.screenshots, dir: 'screenshots' },
    { on: m.memlog, dir: 'memory-log' },
    { on: m.dryrun, dir: 'dryrun' }
  ].filter((x) => x.on)

  try {
    fs.mkdirSync(`${tmpdir}`, { recursive: true })
    fs.copyFileSync(`${sdcard}/run.sh`, `${tmpdir}/run.sh`)
    aioLog('Copied master run.sh')
  } catch (e) {
    aioLog('ERROR COPYING run.sh', e)
    return
  }

  var copyNext = function (i) {
    if (i >= modules.length) {
      finishUsbMods(user)
      return
    }
    copydir(`${sdcard}/${modules[i].dir}`, `${tmpdir}/${modules[i].dir}`, (err) => {
      if (err) {
        aioLog(`ERROR COPYING ${modules[i].dir} module`, err)
        return
      }
      aioLog(`Copied ${modules[i].dir} module`)
      copyNext(i + 1)
    })
  }
  copyNext(0)
}

function finishUsbMods (user) {
  var m = user.usbmods || {}
  var bool = (v) => (v ? '1' : '0')
  var conf = `######################################
## autorun.conf
## Config file for the Master Autorun Script (run.sh)
## Do Not Run Script = 0
## Run Script = 1
## Generated by MZD-AIO-TI
######################################

### RUN_DRYRUN
##  Dry Run Script (confirms autorun is working)
RUN_DRYRUN=${bool(m.dryrun)}

### RUN_ADB
##  SSH over USB via ADB
RUN_ADB=${bool(m.adb)}

### RUN_SSH
##  Temporary SSH Access (Wi-Fi AP, ssh on port 7777)
RUN_SSH=${bool(m.sshWifi)}

### RUN_SSH_ETH
##  Ethernet SSH - wired SSH over a USB-Ethernet dongle (ssh on port 24000)
RUN_SSH_ETH=${bool(m.sshEth)}

### RUN_WIFI
##  Wifi AP Toggle Script
RUN_WIFI=${bool(m.wifiAP)}

### RUN_SS
##  Take Screenshots
RUN_SS=${bool(m.screenshots)}

### RUN_AA
##  Run Android Auto Headunit App (firmware 59 and older)
RUN_AA=${bool(m.aa)}
##  Android Auto sub-options (only used when RUN_AA=1)
AA_WIFI=${bool(m.aaWifi)}
AA_CARGPS=${bool(m.aaCarGPS)}
AA_REVGPS=${bool(m.aaRevGPS)}

### RUN_ML
##  Memory Logging
RUN_ML=${bool(m.memlog)}
`
  try {
    fs.writeFileSync(`${tmpdir}/autorun.conf`, conf)
    aioLog('Wrote autorun.conf from selected mods')
  } catch (e) {
    aioLog('ERROR WRITING autorun.conf', e)
    return
  }
  /* docs are not needed on the drive */
  removeMatching(tmpdir, '**/*.md')
  removeMatching(tmpdir, '**/README.txt')
  filesComplete = true
  opsComplete = true
  printAIOlog()
}

function writePresetMessageFile (result) {
  try {
    fs.mkdirSync(`${varDir}/message_replies/jci/settings/configurations`, { recursive: true })
    fs.writeFileSync(`${varDir}/message_replies/jci/settings/configurations/blm_msg-system.xml`, result)
    snackbar('Preset Messages Saved!')
  } catch (e) {
    snackbar(`ERROR CREATING PRESET MESSAGES FILE 'blm_msg-system.xml': ${e}`)
  }
}

function copyPresetMessageFile () {
  if (fs.existsSync(`${varDir}/message_replies`)) {
    copydir(`${varDir}/message_replies`, `${tmpdir}/config/message_replies`, (err) => {
      if (err) {
        aioLog(err + ' copy default preset text messages')
        addTweakDir('message_replies', true)
      } else {
        aioLog('Copied Preset Messages!')
      }
    })
  } else {
    aioLog('Copy default preset text messages')
    addTweakDir('message_replies', true)
  }
}
