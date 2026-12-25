/* jshint esversion:6, -W117 */
// Update messages from lib/auto-update
function showUpdate (text, onclick) {
  const item = document.getElementById('update-available')
  item.hidden = !text
  item.firstElementChild.textContent = text
  item.firstElementChild.onclick = (event) => {
    event.preventDefault()
    onclick()
  }
}
ipc.on('update-not-available', () => showUpdate(''))
ipc.on('update-available-alert', () => showUpdate('Downloading an update…', () => externalLink('releases')))
ipc.on('update-err', () => showUpdate('Update failed, download it here', () => externalLink('releases')))
ipc.on('update-downloaded', () => showUpdate('Restart to update', () => ipc.send('update-and-restart')))
ipc.on('dl-progress', (event, megaBytes, fileName, totalSize) => {
  if ((megaBytes / totalSize) < 1) {
    if ($('#progress').length) {
      // document.getElementById('progress').innerHTML = '<div class="w3-progress-container"><div id="progBar" class="w3-progressbar w3-green" style="width:' + parseInt((megaBytes / totalSize) * 100) + '%"><span class="w3-center w3-text-black color-progress">' + megaBytes.toFixed(2) + 'MB | ' + parseInt((megaBytes / totalSize) * 100) + '%</span></div>'
    } else {
      showNotification('Downloading Please wait <img src="./files/img/load-1.gif" alt="...">', `<div id="dl-notif"><h5>Downloading ${fileName}: </h5><span id="progress"></span></div>`, 0)
    }
  } else {
    document.getElementById('progress').innerHTML = `${fileName} Download Complete.`
    snackbar(`${fileName} Download Complete.`)
    $('#progress').parent().fadeOut('1000')
  }
})
ipc.on('notif-progress', (event, message) => {
  if ($('#progress').length) {
    document.getElementById('dl-notif').innerHTML = message
    $('#dl-notif').parent().hide(1000)
    snackbar(message)
  } else {
    showNotification('Download', `<div id="dl-notif">${message}</div>`, 10)
  }
})
ipc.on('notif-bg-saved', (event, message) => {
  showNotification('Background', `<div id="dl-notif">${message}</div>`, 10)
})

function showNotification (title, message, fadeouttime, callback) {
  $('#notices').show()
  var notice = document.createElement('div')
  notice.setAttribute('class', 'notice')
  notice.innerHTML = `<span class="w3-closebtn w3-display-topright" onclick="$(this).parent().hide((${fadeouttime}+1)*1000)">&times;</span><div class="w3-hover-text-indigo">${message}</div>`
  document.getElementById('notices').appendChild(notice)
  if (fadeouttime !== 0) {
    setTimeout(function () {
      $('#notices *').fadeOut(fadeouttime * 1000)
    }, 3000)
  }
  // document.body.appendChild(notice)
  var nohtml = message ? String(message).replace(/<[^>]+>/gm, '') : ''
  snackbar(`<img src='icon.ico' onerror='$(this).hide()'> ${nohtml}`)
  let myNotification = new Notification(title, {
    body: nohtml,
    icon: 'icon.ico',
    silent: true
  })
  if (callback) {
    myNotification.onclick = () => {
      callback()
    }
  } else {
    myNotification.onclick = () => {
      ipc.send('focus-main-window')
      console.log('Notification clicked: ' + myNotification.timestamp)
    }
  }
}
ipc.on('snackbar-msg', (event, message) => {
  snackbar(message)
})

function snackbar (message, mtime) {
  /* $('#snackbar').append('body')
  var x = document.getElementById('snackbar')
  x.innerHTML = message
  x.className = 'show w3-card-12'
  setTimeout(function () { x.className = x.className.replace('show', '') }, 1500) */
  $.gritter.add({
    title: 'MZD-AIO',
    text: message,
    time: mtime * 1000 || 5000
  })
}

function snackbarstay (message) {
  // $('#snackbar').append('body')
  // var x = document.getElementById('snackbar')
  // x.innerHTML = message + '<div onclick="$(this).parent().removeClass(\'stay\')" class="w3-xxlarge w3-display-topright w3-close-btn w3-hover-text-red" style="margin-top:-15px;cursor:pointer;">&times;</div>'
  // x.className = 'stay w3-card-12'
  $.gritter.add({
    title: 'MZD-AIO',
    text: message,
    sticky: true
  })
}
