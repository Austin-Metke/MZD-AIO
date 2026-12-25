'use strict'

const { ipcMain: ipc, BrowserWindow } = require('electron')
const { autoUpdater } = require('electron-updater')

// The window can be closed while a download is running
const send = (channel) => BrowserWindow.getAllWindows().forEach((win) => win.webContents.send(channel))

module.exports = function update () {
  let available = false
  autoUpdater.on('error', (e) => {
    console.error(e.message)
    // No connection or no release yet: only worth a message when there was an update
    if (available) send('update-err')
  })
  autoUpdater.on('update-available', () => {
    available = true
    send('update-available-alert')
  })
  autoUpdater.on('update-not-available', () => send('update-not-available'))
  autoUpdater.on('update-downloaded', () => ipc.emit('update-downloaded', autoUpdater))
  // The 'error' event reports failures; an unhandled rejection would quit the app
  autoUpdater.checkForUpdates().catch(() => {})
}
