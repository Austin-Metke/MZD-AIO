/* jshint esversion:6, -W033, -W117, -W097, -W116 */
ipc.on('already-downloaded', function (event, filename) {
  bootbox.confirm({
    message: 'You have already downloaded these files! Would you like to redownload and overwrite files?',
    buttons: {
      cancel: {
        label: 'No - Use The Files I already Have',
        className: 'btn-success'
      },
      confirm: {
        label: 'Yes - Redownload Files',
        className: 'btn-danger'
      }
    },
    callback: function (result) {
      if (result) {
        ipc.send('resume-dl')
      } else {
        ipc.send('cancel-dl')
      }
    }
  })
})
ipc.on('selected-joined-bg', function (event, filepath) {
  if(filepath && filepath[0]) {
    var outFile = `${getBackground}`
    clipboard.writeImage(filepath[0])
    joinedPhoto(filepath[0])
    let bgNotification = new Notification('Background', {
      body: `Your Infotainment Background Will Be Changed To: ${filepath[0]}`,
      icon: 'favicon.ico',
      silent: true
    })
    bgNotification.onclick = () => {}
    //snackbar(`Your Infotainment Background Will Be Changed To: <img src="${filepath[0]}?` + new Date().getTime() + `" alt="${filepath[0]}">`)
  }
})
ipc.on('selected-bg', function (event, filepath) {
  var outFile = `${getBackground}`
  document.getElementById('selected-file').innerHTML = `Your Selected Background Image: ${filepath}`
  var warnMsg = '{{mainOps.retain.toolTip}}'
  fs.writeFileSync(`${outFile}`, nativeImage.createFromPath(`${filepath}`).resize({ 'width': 800, 'height': 480 }).toPNG())
  let bgNotification = new Notification('Background', {
    body: `Your Infotainment Background Will Be Changed To: ${filepath}`,
    icon: 'favicon.ico',
    silent: true
  })
  snackbar(`Your Infotainment Background: <img src="${outFile}?` + new Date().getTime() + `" alt="${filepath}">`)
  bgNotification.onclick = () => {
    $('#imgframe').click()
  }
  ipc.emit('set-bg')
})
ipc.on('selected-offscreen-bg', function (event, filepath) {
  var outFile = `${varDir}/OffScreenBackground.png`
  fs.writeFileSync(`${outFile}`, nativeImage.createFromPath(`${filepath}`).resize({ 'width': 800, 'height': 480 }).toPNG())
  let bgNotification = new Notification('Background', {
    body: `Your Off Screen Background Will Be Changed To: ${filepath}`,
    icon: 'favicon.ico',
    silent: true
  })
  bgNotification.onclick = () => {}
  snackbar(`Your Infotainment Off-Screen Background: <img src="${outFile}?` + new Date().getTime() + `" alt="${filepath}">`)
})
ipc.on('set-bg', (event, prev) => {
  var bgNoCache = `${getBackground}?` + new Date().getTime()
  document.getElementById('imgframe').innerHTML = `<img src='${bgNoCache}' />`
  document.getElementById('imgmodal').innerHTML = `<img src='${bgNoCache}' />`
  if (prev === true) {
    $('#imgframe').click()
  }
})
ipc.on('selected-album-art', function (event, filepath) {
  var outFile = `${varDir}/no_artwork_icon.png`
  $('.blnk-albm-art').hide()
  $('#blnk-albm-img').show()
  settings.set('blank-album-art', `${filepath}`)
  fs.writeFileSync(`${outFile}`, nativeImage.createFromPath(`${filepath}`).resize({ 'width': 146, 'height': 146 }).toPNG())
  setTimeout(function () {
    var bgNoCache = `<img src="${varDir}/no_artwork_icon.png?` + new Date().getTime() + `">`
    $('#blnk-albm-img').html(`${bgNoCache}`)
    snackbar(`Blank Album Art: ${bgNoCache}`)
  }, 2000)
})
ipc.on('close-featherlight', function (event) {
  $.featherlight.current().close()
})
ipc.on('open-translator', function () {
  ipc.send('focus-main-window')
  $('#openTranslator').click()
})
ipc.on('go-home', function () {
  ipc.send('focus-main-window')
  $('#goHome').click()
})
