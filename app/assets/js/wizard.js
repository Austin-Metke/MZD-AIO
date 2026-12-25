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
    { title: 'Apps', ids: [19, 24, 25, 27, 28] },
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

  $scope.groups = GROUPS.map(({ title, ids }) => ({
    title,
    items: ids.map((id) => id === METER ? meter : typeof id === 'string' ? mainItem(id) : optionItem(id)).filter(Boolean)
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
  $scope.isOn = (item) => item.id === METER ? $scope.user.mzdmeter.inst : list(item).includes(item.id)
  $scope.isOff = (item) => item.id === METER ? $scope.user.mzdmeter.uninst : !item.main && list(item).includes(item.id + 100)
  // remove: uninstall it from the car. Install and uninstall exclude each other.
  $scope.toggle = (item, remove = false) => {
    if (item.id === METER) {
      const key = remove ? 'uninst' : 'inst'
      const on = !$scope.user.mzdmeter[key]
      Object.assign($scope.user.mzdmeter, { inst: false, uninst: false }, { [key]: on })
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
  $scope.hasOptions = () => items.some((item) => $scope.isOn(item) &&
    (item.main ? MAIN_WITH_OPTIONS.includes(item.key) : ($scope.options.find((option) => Number(option.id) === item.id) || {}).extraOps))

  $scope.applyTheme = (save) => {
    document.documentElement.dataset.theme = $scope.user.darkMode ? 'dark' : 'light'
    if (save) settings.set('darkMode', $scope.user.darkMode)
  }
}
