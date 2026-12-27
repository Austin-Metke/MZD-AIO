/* jshint esversion:8, -W033, -W117, -W097 */
/**
 * Everything after "Build": shows the progress, copies the build to a USB
 * drive, checks the copy and explains what to do in the car.
 * build-tweaks.js calls start, log, error, failed and built.
 */
const buildPanel = (function () {
  const FORMAT_HELP = {
    win32: ['Open <b>This PC</b>, right-click the drive and choose <b>Format</b>.', 'Choose <b>FAT32</b> as file system and select <b>Start</b>. Windows only offers FAT32 up to 32 GB, use a drive of 8 to 32 GB.', 'If the car still does not find the drive: in <b>Disk Management</b>, Properties of the disk, Volumes, the partition style must be <b>MBR</b>.'],
    darwin: ['Open <b>Disk Utility</b>, choose <b>View &gt; Show All Devices</b> and select the drive itself, not the volume below it.', 'Choose <b>Erase</b> with the format <b>MS-DOS (FAT)</b> and the scheme <b>Master Boot Record</b>.'],
    linux: ['Open <b>Disks</b> (gnome-disks) and select the drive.', 'Choose <b>Format Disk</b> with <b>MBR / DOS</b> partitioning.', 'Create one partition with the type <b>For use with all systems (FAT)</b>.']
  }
  const BEFORE = 'Start the engine, or leave the ignition on with a good battery. Wait until the normal Mazda screen is shown.'
  const PLUG_IN = 'Remove other USB drives. Plug this drive straight into a USB port of the car that plays music, without a hub or extension cable.'
  const WAIT = 'Leave the drive in and the ignition on. This takes several minutes, messages on the screen show what is being installed. The system restarts by itself.'
  const CAR_STEPS = {
    launcher: [BEFORE, PLUG_IN,
      'The question <b>MZD-AIO: install the changes on this USB drive?</b> appears. Tap <b>INSTALL</b>, or choose it with the commander knob.', WAIT,
      'Take the drive out when the system has restarted. If the question appears again before that, choose <b>CANCEL</b>.'],
    package: [BEFORE, PLUG_IN,
      'Wait up to 3 minutes for the message <b>MZD-AIO-TI: detected compatible version</b> and tap <b>YES - GO ON</b>, or choose it with the commander knob.', WAIT,
      'Take the drive out when the message says so.'],
    autorun: ['Turn the ignition off and wait until the screen is dark.', 'Plug this drive straight into a USB port of the car.', 'Turn the ignition on. The autorun script in the car starts the drive about a minute after the Mazda logo.', 'If a question appears, answer it on the touchscreen or with the commander knob.'],
    serial: ['Copy the <b>XX</b> folder from the drive to the car over the serial connection.', 'The steps are under Help &gt; Serial Connection Instructions.']
  }
  // Wireless Android Auto: the mod asks its own questions in the car
  const DONGLE = 'When the screen says it is installed, swap the USB drive for the Wi-Fi dongle, then switch the car off and on again. Leave the dongle plugged in. The first time, Android Auto appears after about two and a half minutes.'
  const ANDROID_AUTO = {
    install: ['Choose <b>INSTALL</b>. If it is already installed, this updates it and changes its settings.', DONGLE],
    uninstall: ['Choose <b>OTHER</b>, then <b>UNINSTALL</b>.', 'When the screen says it is removed, take the drive out and switch the car off and on again.']
  }
  // userOps: the choices this drive was built with
  function carSteps () {
    if (!hasAndroidAuto(userOps)) return CAR_STEPS[method]
    const mod = ANDROID_AUTO[userOps.androidAuto.uninst ? 'uninstall' : 'install']
    const start = ['Park and start the car. Wait two minutes, and keep the car on until everything is done.', 'If the Wi-Fi dongle is plugged in, unplug it and wait another minute.', PLUG_IN]
    if (userOps.androidAuto.only) return [...start, ...mod]
    return [...start,
      'The question <b>Install the tweaks on this USB drive?</b> appears. Tap <b>INSTALL</b>, or choose it with the commander knob.', WAIT,
      'Leave the drive in after the restart. The question <b>Open Wireless Android Auto?</b> appears, choose <b>OPEN</b>. If it does not appear, plug the drive in again.', ...mod]
  }
  let root, folder, method, drives, poll, state, selected
  let lastLog = ''
  let driveKey = null

  const el = (selector) => root.querySelector(selector)
  const size = (bytes) => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`

  // state: working | drives | copying | done | failed
  function show (next, title, html = '') {
    state = next
    if (next !== 'drives') stopPolling()
    root.dataset.state = next
    root.hidden = false
    document.body.classList.add('build-open')
    el('.bp-title').textContent = title
    el('.bp-body').innerHTML = html
    root.querySelectorAll('[data-progress]').forEach((step) => {
      const order = ['working', 'drives', 'done']
      const at = order.indexOf(next === 'copying' ? 'drives' : next)
      const index = order.indexOf(step.dataset.progress)
      step.classList.toggle('is-active', index === at)
      step.classList.toggle('is-done', index < at || (next === 'done'))
    })
    el('.bp-title').focus()
  }

  function start (dir) {
    folder = dir
    selected = null
    root = document.getElementById('buildPanel')
    root.onclick = onClick
    lastLog = ''
    show('working', 'Building your files', '<div class="bp-bar is-busy"><span></span></div><p class="bp-log" aria-live="polite"></p><p class="bp-hint">The swap file and color themes take the longest.</p>')
    el('.bp-details').innerHTML = ''
  }

  function log (message) {
    lastLog = String(message)
    if (!root) return
    const line = el('.bp-log')
    if (line) line.textContent = lastLog
    const item = document.createElement('li')
    item.textContent = lastLog
    el('.bp-details').append(item)
  }

  function error (message, details) {
    if (!root) return
    const item = document.createElement('li')
    item.className = 'is-error'
    item.textContent = `${message}: ${details}`
    el('.bp-details').append(item)
  }

  function failed () {
    const errors = [...root.querySelectorAll('.bp-details .is-error')].map((item) => `<li>${item.innerHTML}</li>`).join('')
    show('failed', 'The build did not finish', `<p>Nothing was copied to a USB drive.</p><ul class="bp-errors">${errors}</ul>
      <div class="bp-actions"><button type="button" class="aio-btn" data-act="log">Show the log</button><button type="button" class="aio-btn is-primary" data-act="close">Back to the tweaks</button></div>`)
  }

  function built (dir, start) {
    folder = dir
    method = start
    driveKey = null
    showDrives()
  }

  /* ---- USB drive ---- */
  function showDrives (message = '') {
    show('drives', 'Copy to a USB drive', `${message}
      <p>Plug in a USB drive of 8 to 32 GB, formatted as FAT32. Files on the drive are kept.</p>
      <div class="bp-drives" aria-live="polite"><p class="bp-searching">Looking for USB drives…</p></div>
      <details class="bp-format"><summary>How do I format a drive as FAT32?</summary><p><b>Formatting erases everything on the drive.</b></p><ol>${(FORMAT_HELP[process.platform] || FORMAT_HELP.linux).map((step) => `<li>${step}</li>`).join('')}</ol></details>
      <label class="bp-delete"><input type="checkbox" id="rmCpDirCheck"> Delete the copy on this computer afterwards</label>
      <div class="bp-actions">
        <button type="button" class="aio-btn" data-act="close">Back to the tweaks</button>
        <button type="button" class="aio-btn" data-act="folder">Open the folder instead</button>
        <button type="button" class="aio-btn is-primary" data-act="copy" disabled>Copy to the USB drive</button>
      </div>`)
    el('#rmCpDirCheck').checked = settings.get('delCopyFolder', false)
    driveKey = null
    refreshDrives()
  }

  function stopPolling () {
    clearTimeout(poll)
    poll = null
  }

  // Drives can be plugged in while this is open
  async function refreshDrives () {
    let html
    try {
      drives = await usb.listDrives(drivelist)
      const needed = (await usb.listFiles(folder)).reduce((sum, file) => sum + file.size, 0)
      for (const drive of drives) drive.problem = driveProblem(drive, needed)
      const key = JSON.stringify(drives.map(({ path, problem, fileSystem }) => [path, problem, fileSystem]))
      if (key === driveKey) return again()
      driveKey = key
      const usable = drives.filter((drive) => !drive.problem)
      if (!usable.some((drive) => drive.path === selected)) selected = usable.length === 1 ? usable[0].path : null
      html = drives.length ? drives.map(driveCard).join('') : '<p class="bp-empty">No USB drive found yet. It appears here as soon as you plug it in.</p>'
    } catch (e) {
      appendAIOlog(`USB drives could not be listed: ${e}`)
      html = `<p class="bp-empty">The USB drives could not be listed (${escapeHTML(e.message || e)}). Choose "Open the folder instead" and copy everything in it to the drive yourself.</p>`
    }
    if (state !== 'drives') return
    el('.bp-drives').innerHTML = html
    el('[data-act="copy"]').disabled = !selected
    again()
  }
  function again () {
    stopPolling()
    if (state === 'drives') poll = setTimeout(refreshDrives, 2500)
  }

  function driveProblem (drive, needed) {
    if (drive.readOnly) return 'This drive is write-protected.'
    if (drive.fat === false) return `The car can't read ${drive.fileSystem.toUpperCase()} drives. Format it as FAT32 first.`
    if (drive.free !== null && drive.free < needed) return `Not enough space: ${size(needed)} needed, ${size(drive.free)} free.`
    return ''
  }

  function driveCard (drive, index) {
    const facts = [drive.path, drive.fileSystem && drive.fileSystem.toUpperCase(), drive.size && size(drive.size), drive.free !== null && `${size(drive.free)} free`].filter(Boolean).join(' · ')
    const note = drive.problem || (drive.gpt ? 'This drive uses a GPT partition table, the car needs MBR. It may not be found.' : '')
    return `<label class="bp-drive${drive.problem ? ' is-blocked' : ''}">
      <input type="radio" name="bpDrive" value="${index}" ${drive.problem ? 'disabled' : ''} ${drive.path === selected ? 'checked' : ''}>
      <span class="icon-usb bp-drive-icon"></span>
      <span class="bp-drive-text"><b>${escapeHTML(drive.name)}</b><small>${escapeHTML(facts)}</small>${note ? `<small class="bp-warn">${escapeHTML(note)}</small>` : ''}</span></label>`
  }

  // replace: the user agreed to delete the files of other installers
  async function copy (replace = false) {
    const drive = selected
    settings.set('delCopyFolder', el('#rmCpDirCheck') ? el('#rmCpDirCheck').checked : settings.get('delCopyFolder', false))
    const target = method === 'serial' ? path.join(drive, 'XX') : drive
    try {
      const old = method === 'serial' ? [] : await usb.findOldScripts(folder, drive)
      const foreign = old.filter((file) => !file.aio)
      if (foreign.length && !replace) {
        show('drives', 'This drive has another installer on it', `<p>The car would start these files instead of, or together with, your tweaks:</p>
          <ul class="bp-errors">${foreign.map(({ file }) => `<li><code>${escapeHTML(file)}</code></li>`).join('')}</ul>
          <div class="bp-actions"><button type="button" class="aio-btn" data-act="drives">Use another drive</button><button type="button" class="aio-btn is-danger" data-act="replace">Delete these files and copy</button></div>`)
        stopPolling()
        return
      }
      show('copying', 'Copying to the USB drive', '<div class="bp-bar"><span></span></div><p class="bp-log" aria-live="polite">Do not unplug the drive.</p>')
      for (const { file } of old) await fs.promises.rm(path.join(drive, file))
      await usb.copyBuild(folder, target, (done, total) => {
        el('.bp-bar span').style.width = `${Math.round(done / total * 100)}%`
        el('.bp-log').textContent = done < total ? `${size(done)} of ${size(total)}. Do not unplug the drive.` : 'Checking the copy…'
      })
      appendAIOlog(`Files copied to ${target}`)
      if (settings.get('delCopyFolder', false)) await fs.promises.rm(folder, { recursive: true, force: true })
      done(drive)
    } catch (e) {
      appendAIOlog(`Copying to ${target} failed: ${e}`)
      showDrives(`<p class="bp-alert" role="alert">Copying failed: ${escapeHTML(e.message || e)}. Unplug the drive, plug it in again and retry.</p>`)
    }
  }

  /* ---- Finished ---- */
  function done (drive) {
    const firmware = firmwares.byId(userOps.firmware)
    const unsure = method === 'launcher' && firmware && firmware.group < 8
      ? '<p class="bp-alert">Starting without a keyboard is confirmed for 74.00.324. It may not work on your firmware: if no question appears, nothing was changed.</p>' : ''
    show('done', drive ? 'Your USB drive is ready' : 'Your files are ready', `
      ${drive ? '' : `<p>Copy <b>everything in</b> this folder, not the folder itself, to a FAT32 USB drive:</p><p><code>${escapeHTML(folder)}</code></p>`}
      ${drive ? '<p class="bp-eject"><button type="button" class="aio-btn is-primary" data-act="eject">Eject the drive safely</button> <span class="bp-ejected" aria-live="polite">Do this before you unplug it.</span></p>' : ''}
      <h3>In the car</h3>${unsure}<ol class="bp-steps">${carSteps().map((step) => `<li>${step}</li>`).join('')}</ol>
      <details class="bp-format"><summary>Nothing happens in the car?</summary><ul>
        <li>Try the other USB port, and wait 3 minutes.</li><li>Check that the drive is FAT32 with an MBR partition table.</li>
        <li>Check that the files are at the top level of the drive, not inside a folder.</li>
        ${method === 'launcher' ? '<li>On a Mac, use the eject button here. Finder leaves hidden files that can stop the car from finding the drive.</li>' : ''}</ul></details>
      <p class="bp-hint">Keep the drive. The log files on it show what was installed.</p>
      <div class="bp-actions"><button type="button" class="aio-btn" data-act="log">Show the log</button><button type="button" class="aio-btn" data-act="close">Back to the tweaks</button><button type="button" class="aio-btn" data-act="quit">Close the app</button></div>`)
    root.dataset.drive = drive || ''
  }

  async function onClick (event) {
    const radio = event.target.closest('input[name="bpDrive"]')
    if (radio) {
      selected = drives[radio.value].path
      el('[data-act="copy"]').disabled = false
      return
    }
    const button = event.target.closest('[data-act]')
    if (!button || button.disabled) return
    switch (button.dataset.act) {
      case 'copy': return copy()
      case 'replace': return copy(true)
      case 'drives': return showDrives()
      case 'folder':
        openCopyFolder()
        return done(null)
      case 'log': return $('#opn-mzd-log').click()
      case 'quit': return window.close()
      case 'close': return close()
      case 'eject': {
        button.disabled = true
        el('.bp-ejected').textContent = 'Ejecting…'
        const ok = await usb.eject(root.dataset.drive).catch(() => false)
        button.disabled = ok
        el('.bp-ejected').textContent = ok ? 'You can unplug the drive now.' : 'That did not work. Eject the drive in your file manager instead.'
      }
    }
  }

  function close () {
    stopPolling()
    root.hidden = true
    document.body.classList.remove('build-open')
  }

  return { start, log, error, failed, built, close, get state () { return state } }
})()
