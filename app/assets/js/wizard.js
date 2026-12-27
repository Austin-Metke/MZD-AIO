/* jshint esversion:8, -W033, -W117, -W097 */
/**
 * The steps of the tweak installer: which tweaks there are, how they are
 * grouped and which of them suit the firmware. Adds its functions to the
 * scope of MainCtrl.
 */
function addWizard ($scope, $location) {
  // Numbers are ids of $scope.options, names are keys of $scope.mainOps
  const GROUPS = [
    { title: 'Driving', ids: [1, 2, 3, 4, 22] },
    { title: 'Look', ids: ['background', 'colors', 'mainmenu', 'uistyle', 20, 13, 14, 15, 16] },
    { title: 'Menus', ids: [5, 6, 7, 8, 11, 12] },
    { title: 'Music and video', ids: [9, 10, 17, 21, 26] },
    { title: 'Apps', ids: ['androidAuto', 19, 24, 25, 27, 28] },
    { title: 'System', ids: ['wifi', 'sshbringback', 'backup', 'sdcid', 18] }
  ]
  const MAIN_INPUTS = { mainmenu: 'statusbarTweaks', uistyle: 'uistyleTweaks', backup: 'backupJCI' }
  const MAIN_WITH_OPTIONS = ['background', 'colors', 'mainmenu', 'uistyle', 'backup', 'sshbringback']
  const METER = 28

  // "<h5>Title </h5>Text<br>More" to "Text More"
  function summary (help) {
    const doc = new DOMParser().parseFromString(help.replace(/<(br|li|p|h\d)/g, ' <$1'), 'text/html')
    const title = doc.querySelector('h1, h2, h3, h4, h5')
    if (title) title.remove()
    return doc.body.textContent.replace(/\s+/g, ' ').replace(/^[\s.:*]+/, '').trim()
  }

  function mainItem (key) {
    const tweak = $scope.mainOps[key]
    return { key, id: tweak.id, main: MAIN_INPUTS[key] || key, name: tweak.label, help: tweak.toolTip, img: tweak.img }
  }
  function optionItem (id) {
    const tweak = $scope.options.find((option) => Number(option.id) === id)
    return tweak && { key: id, id, name: tweak.OpName, help: tweak.toolTip, img: tweak.img, risky: tweak.safetylvl !== 'safe' }
  }
  const meter = { key: METER, id: METER, name: 'MZD Meter', help: 'An advanced speedometer app. Unfinished, only parts of it work.', risky: true }

  const android = {
    key: 'androidAuto',
    id: 'androidAuto',
    name: 'Wireless Android Auto',
    risky: true,
    help: `<h5>Wireless Android Auto</h5>Android Auto over 5 GHz Wi-Fi on the car's own screen. It connects by itself when you start the car.
      <h5>What you need</h5><ul><li>Firmware 74.00.324A. Other versions are refused in the car.</li>
      <li>A USB Wi-Fi dongle with a Realtek RTL8811AU or RTL8821AU chip. No other chip works. It stays in the USB port, so wired Android Auto and music from USB are not available meanwhile.</li>
      <li>An Android phone with Android Auto, already paired with the car.</li>
      <li>The dongle uses US Wi-Fi channels: only for use in the United States.</li></ul>
      <h5>Good to know</h5><ul><li>This is version ${androidAuto.RELEASE.version}, a beta that has only been run on a 2016 CX-5.</li>
      <li>It changes two startup files, and its uninstaller puts them back. There is no proven way to recover a system that no longer starts.</li>
      <li>The same USB drive installs, updates and uninstalls it. Removing the AIO tweaks does not remove it unless you choose that in the car.</li></ul>
      More about it: <a href="https://github.com/Austin-Metke/wireless-android-auto-mod">Wireless Android Auto Mod</a>`
  }
  // These are not in a list of ids: $scope.user has { inst, uninst } for each
  const OWN = { [METER]: 'mzdmeter', androidAuto: 'androidAuto' }
  const own = (item) => OWN[item.key] && $scope.user[OWN[item.key]]

  $scope.groups = GROUPS.map(({ title, ids }) => ({
    title,
    items: ids.map((id) => id === METER ? meter : id === 'androidAuto' ? android : typeof id === 'string' ? mainItem(id) : optionItem(id)).filter(Boolean)
  }))
  const items = $scope.groups.flatMap((group) => group.items)
  for (const item of items) item.summary = summary(item.help || '')

  /* ---- Steps ---- */
  $scope.stepNames = ['Your car', 'Tweaks', 'Options', 'Build']
  $scope.step = 1
  $scope.category = ''
  $scope.goStep = (step) => {
    $scope.step = Math.min(Math.max(step, 1), $scope.stepNames.length)
    window.scrollTo(0, 0)
  }
  $scope.isTweaks = () => {
    const { autorun, restore } = $scope.user
    return !$location.path().replace('/', '') && !autorun.installer && !autorun.usbmods && !restore.full
  }
  $scope.modeName = () => {
    const { autorun, restore } = $scope.user
    if (restore.full) return 'Remove all tweaks'
    if ($location.path().includes('casdk')) return 'CASDK apps'
    if ($location.path().includes('translate')) return 'Translator'
    return autorun.usbmods ? 'USB mods' : 'Autorun and recovery'
  }

  /* ---- Firmware ---- */
  $scope.firmwares = firmwares.FIRMWARES.slice().reverse()
  $scope.firmware = () => firmwares.byId($scope.user.firmware) || $scope.firmwares[0]
  $scope.status = (item) => firmwares.tweakStatus(item.key, $scope.firmware())
  $scope.warning = (item) => firmwares.tweakWarning(item.key, $scope.firmware())
  // Runs after the firmware changed or a saved selection was loaded
  $scope.firmwareChanged = () => {
    if (!firmwares.byId($scope.user.firmware)) $scope.user.firmware = $scope.firmwares[0].id
    persistantData.set('firmware', $scope.user.firmware)
    for (const item of items) {
      if ($scope.isOn(item) && $scope.status(item) === 'unavailable') $scope.toggle(item)
    }
    if ($scope.status(android) === 'unavailable') $scope.user.androidAuto.uninst = false
    const { locked, latest } = $scope.firmware()
    if (locked) $scope.user.dataDump = false
    if (!latest) $scope.user.allowUntested = false
    if ($scope.status({ key: 25 }) === 'unavailable') $scope.user.usbmods.aa = false
  }
  $scope.setDetected = (version) => {
    const firmware = firmwares.fromVersion(version)
    if (!firmware) return
    $scope.detected = version
    $scope.user.firmware = firmware.id
    $scope.firmwareChanged()
  }

  /* ---- Selection ---- */
  const list = (item) => item.main ? $scope.user.mainOps : $scope.user.options
  $scope.isOn = (item) => own(item) ? own(item).inst : list(item).includes(item.id)
  $scope.isOff = (item) => own(item) ? own(item).uninst : !item.main && list(item).includes(item.id + 100)
  // remove: uninstall it from the car. Install and uninstall exclude each other.
  $scope.toggle = (item, remove = false) => {
    if (own(item)) {
      const key = remove ? 'uninst' : 'inst'
      const on = !own(item)[key]
      Object.assign(own(item), { inst: false, uninst: false }, { [key]: on })
      return
    }
    const ids = list(item)
    const wanted = item.id + (remove ? 100 : 0)
    const on = !ids.includes(wanted)
    for (const id of item.main ? [item.id] : [item.id, item.id + 100]) {
      if (ids.includes(id)) ids.splice(ids.indexOf(id), 1)
    }
    if (on) ids.push(wanted)
    if (item.key === 'background') {
      // These belong to the background and have no card of their own
      if (!on) $scope.user.mainOps = ids.filter((id) => ![6, 10, 106, 110].includes(id))
      updateBgModal()
    }
  }
  const visible = (item) => item.id !== METER || $scope.user.mzdmeter.show || $scope.user.mzdmeter.inst || $scope.user.mzdmeter.uninst
  $scope.matches = (item) => visible(item) && `${item.name} ${item.summary}`.toLowerCase().includes(($scope.user.twkfltr || '').trim().toLowerCase())
  $scope.anyMatch = () => $scope.groups.some((group) => (!$scope.category || $scope.category === group.title) && group.items.some($scope.matches))
  // Same array as long as nothing changed, ng-repeat compares it
  let last = []
  $scope.selected = () => {
    const now = items.filter((item) => $scope.isOn(item) || $scope.isOff(item))
    if (now.length !== last.length || now.some((item, index) => item !== last[index])) last = now
    return last
  }
  $scope.hasOptions = () => $scope.isOn(android) || items.some((item) => $scope.isOn(item) &&
    (item.main ? MAIN_WITH_OPTIONS.includes(item.key) : ($scope.options.find((option) => Number(option.id) === item.id) || {}).extraOps))

  /* ---- Wireless Android Auto ---- */
  $scope.androidAuto = () => $scope.isOn(android) || $scope.isOff(android)
  $scope.onlyAndroidAuto = () => $scope.androidAuto() && $scope.selected().length === 1
  // Where a chosen tweak and the mod get in each other's way
  $scope.androidAutoNotes = () => {
    if (!$scope.isOn(android)) return []
    const { options, androidAuto: { settings } } = $scope.user
    return [
      options.includes(18) && 'The swap file needs its USB drive in the car all the time, and so does the Wi-Fi dongle. Leave the swap file out if your car has only one free USB port.',
      options.includes(17) && 'The video player reads videos from a USB drive. Unplug the Wi-Fi dongle before you start the car when you want to use it.',
      options.includes(11) && 'Remove Message Replies ends with a factory reset, which can delete Wireless Android Auto. Install the tweaks first and Wireless Android Auto after the restart, or install it again.',
      options.includes(1) && settings.touch !== 'driving' && 'The Touchscreen tweak keeps the car\'s own menus touchable while driving. Your choice for Android Auto only applies inside Android Auto.'
    ].filter(Boolean)
  }

  $scope.applyTheme = (save) => {
    document.documentElement.dataset.theme = $scope.user.darkMode ? 'dark' : 'light'
    if (save) settings.set('darkMode', $scope.user.darkMode)
  }
}
