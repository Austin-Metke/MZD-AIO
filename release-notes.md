 [Full Changelog](changelog.htm)

### v2.9.0

#### Installation
- **No keyboard needed.** On 59.00.502 and newer a launcher on the USB drive starts
  the installation and you confirm by touch or with the commander knob. It uses the
  method of [TouchTune](https://github.com/Miatafy/TouchTune), which supports 74.00.324.
  Not confirmed on 59.00.502 to 70.
- New app: four steps from firmware to finished USB drive. It finds the drive, checks its
  format and free space, copies and checks the files, ejects it and explains the steps in the car.
- Works on Windows, macOS (Apple silicon and Intel) and Linux.

#### Wireless Android Auto *(new)*
- The [Wireless Android Auto Mod](https://github.com/Austin-Metke/wireless-android-auto-mod) 1.6.6 can
  go on the same USB drive as the tweaks, with its settings in the app. Only for 74.00.324A, and it
  needs a USB Wi-Fi dongle with a Realtek RTL8811AU or RTL8821AU chip.
- The launcher asks in the car which of the two to start. Each can be installed, changed and removed
  without the other, in any order.
- "Remove all tweaks" asks whether to remove it too.
- The app warns about tweaks that need the same USB port or their own Wi-Fi access point.
- Tested with the real scripts of both projects on a computer, not in a car.

#### v74
- Tweaks change single lines of the files Mazda ships instead of replacing them with v70 files.
- Tweaks that break or were not tested on the chosen firmware are blocked or marked.
- The old Android Auto Headunit App no longer installs or starts on v70 and v74 (endless restarts).
- Pictures and colours come back exactly as the car had them. Before, uninstalling put
  pictures from older firmware on the car.
- Audio order keeps CarPlay and Android Auto working when USB moves.
- The diagnostics button, WiFi and SSH no longer bring in parts of older system files.
- Remove Button Backgrounds is no longer marked as untested.
- Installed and uninstalled on a copy of the real 74.00.324A system, not in a car.

#### Fixes
- MZD Meter and CastScreen were installed without files they need.
- Uninstalling the status bar colors left the notification colors behind.
- Speedometer in Slovak, the log of the last build, the WiFi access point configuration,
  drive detection and the update notice.
- Wired SSH (USB mods) is only reachable over the Ethernet dongle, no longer over Wi-Fi.
- Removed the 32-bit Windows build: Electron no longer supports it.

# AIO + CASDK

### v2.8.4

#### Android Auto Headunit App v1.11
- Tweaked Linux Stack TCP Buffers
- More Stable HUD support (It is not perfect yet)
  - Detects if HUD is present, if not available the feature is not used
- **Buttons Remapped:**
  - Home: AA Home screen
  - Ent: AA Music screen
  - Nav: AA Navigation screen
  - Fav: Switch Audio Focus (MZD <-> AA)
  - Call End (Steering Wheel): Exit AA (when not in active call otherwise reject/end call)

#### AIO Tweaks App v1.0
- *Show localStorage* Button shows the contents of localStorage (Values saved by Video Player, AIO Tweaks, and CASDK apps)
- *adb kill-server* Button kills adb server
- *Check IP Address* Button shows IP address (if WIFI or hotspot is connected or else there is no IP address)
- *Wink Test* Button shows test wink notification
- Better behavior from "Start/Stop" Android Auto buttons

#### Date 2 Statusbar / Statusbar Speedometer
- Minor spacing adjustments for date
- Coolant temp color (blue = under 30º; yellow = under 55º)

#### Touchscreen While Driving Option - **DVDs While Driving**
- Enable Playing DVDs while driving (DVD Player Required)

#### Fuel Consumption Tweak *FIXED*
- Added calculations for km/L (as default)
- Added L/100km option (as converted)
- Fixed all calculations (L/100km <-> km/L <-> mpg)
- If you choose the same unit as your default, will show the same value twice - this is expected behavior
 - Example: If your default is mpg and you choose mpg will show same number (in mpg) for both top and bottom values
 - The top value is in your default unit, bottom value is converted to chosen unit

#### Semi-Transparent Parking Sensors
- Now are in relevant colors (Green - Yellow - Orange - Red)

#### No More Beeps
- Fixed for FW v59.00.502+

#### Autorun & Recovery
- Fixed Firewall Recovery (jci-fw.sh)
- Fixed a bug where selecting autorun before compiling Full System Restore would create an autorun installer.
- Added additional WARNING message (and chance to cancel) when choosing to uninstall on FW 59.00.502+ (that tweaking ability will be lost)

#### *__Mac & Linux Quirks__*
- *Fixed* Blank window sometimes when navigating between Tweaks, CASDK, Autorun, & System Restore views
- *Fixed* Some of the "Open" buttons opening incorrect folders or none at all

- Various other bug fixes
