#!/bin/sh
# aio-start.sh - started by the car itself when the USB drive is plugged in.
#
# The name of the .up file next to this script is a small command that the
# Mazda Connect update scanner runs. This way of starting an installer without
# a keyboard comes from TouchTune by Miatafy, Copyright (C) 2026 Miatafy,
# GPL-3.0-or-later, https://github.com/Miatafy/TouchTune
#
# One drive can hold the tweaks (tweaks.sh) and the Wireless Android Auto Mod
# (install-patches.sh). A car only gets one launcher, so this script asks which
# of the two to start. They never run at the same time.
DIR=$(dirname "$(readlink -f "$0")")
DIALOG=${AIO_DIALOG:-/jci/tools/jci-dialog}
GUARD=${AIO_GUARD:-/tmp/aio-start.guard}
AUTORUN=${AIO_AUTORUN:-/tmp/mnt/data_persist/dev/bin/autorun}
# Made by the Android Auto mod while a session runs. RESIDENT: it was started by
# the mod installed in the car, not with RUN ONCE from a USB drive
WAA_LOCK=${AIO_ROOT}/tmp/waa-step5c.lock
WAA_RUN=${AIO_ROOT}/tmp/waa-usb
# Made by tweaks.sh
TWEAKS_GUARD=${AIO_ROOT}/tmp/aio-tweaks.guard

# The scanner can run the command more than once
mkdir "${GUARD}" 2>/dev/null || exit 0
trap 'rmdir "${GUARD}" 2>/dev/null' 0

mount -o rw,remount "${DIR}" 2>/dev/null
# The scanner waits for the output of the command, send it to the USB drive
: >> "${DIR}/aio-start.log" 2>/dev/null && exec >> "${DIR}/aio-start.log" 2>&1 || exec > /dev/null 2>&1
echo "=== $(date) started from ${DIR}"

show_info()
{
  killall -q jci-dialog
  "${DIALOG}" --info --title="MZD-AIO" --text="${1}" --no-cancel &
}
# ask <text> <ok button> <other button>
# Only 0 is the ok button. A dialog that failed is not an answer at all.
ask()
{
  killall -q jci-dialog
  "${DIALOG}" --confirm --title="MZD-AIO" --text="${1}" --ok-label="${2}" --cancel-label="${3}"
  CHOICE=$?
  echo "dialog answer ${CHOICE}"
  [ ${CHOICE} -le 1 ] || exit 0
  return ${CHOICE}
}
# The mod asks its own questions: INSTALL, RUN ONCE, UNINSTALL, SAVE LOGS
start_android_auto()
{
  echo "=== $(date) handing over to the Android Auto mod"
  # The drive gets swapped for the Wi-Fi dongle, don't keep the log open on it
  exec > /dev/null 2>&1
  sh "${DIR}/install-patches.sh" < /dev/null
  exit 0
}
# tweaks.sh restarts the system. Not while the mod still has its own library in
# place of Mazda's: let it put everything back first, like it does by itself.
wait_for_android_auto()
{
  WAITED=0
  while [ -d "${WAA_LOCK}" ] || { [ -e "${WAA_RUN}/RESIDENT" ] && [ ${WAITED} -lt 30 ]; }
  do
    [ ${WAITED} -eq 0 ] && show_info "WIRELESS ANDROID AUTO IS STILL RUNNING\n\nUNPLUG THE WI-FI DONGLE AND WAIT.\nTHE INSTALLATION STARTS WHEN IT HAS STOPPED"
    WAITED=$((WAITED + 2))
    if [ ${WAITED} -gt ${AIO_WAIT:-240} ]
    then
      echo "the Android Auto mod did not stop"
      show_info "WIRELESS ANDROID AUTO DID NOT STOP\nNOTHING WAS CHANGED\n\nUNPLUG THE WI-FI DONGLE, WAIT A MINUTE\nAND PLUG THIS USB DRIVE IN AGAIN"
      sleep 15
      killall -q jci-dialog
      exit 0
    fi
    sleep 2
  done
}

ANDROID_AUTO=0
[ -f "${DIR}/aio-android-auto.txt" ] && [ -f "${DIR}/install-patches.sh" ] && ANDROID_AUTO=1
# After RUN ONCE the mod waits for this drive to save its results on it
if [ ${ANDROID_AUTO} -eq 1 ] && [ ! -e "${WAA_RUN}/RESIDENT" ] && { [ -d "${WAA_LOCK}" ] || ls -d "${WAA_RUN}"/WAA-STEP5C-RUN* > /dev/null 2>&1; }
then
  start_android_auto
fi

SCRIPT=
if [ -f "${DIR}/tweaks.sh" ]
then
  SCRIPT="${DIR}/tweaks.sh"
  TEXT="INSTALL THE CHANGES ON THIS USB DRIVE?\n\nKEEP THE IGNITION ON AND THE USB DRIVE\nPLUGGED IN UNTIL THE SYSTEM RESTARTS"
elif [ -f "${DIR}/run.sh" ]
then
  if [ -f "${AUTORUN}" ]
  then
    echo "autorun is installed and starts run.sh itself"
  else
    SCRIPT="${DIR}/run.sh"
    TEXT="START THE MODS ON THIS USB DRIVE?"
  fi
fi
if [ -d "${TWEAKS_GUARD}" ]
then
  echo "tweaks.sh is already running"
  exit 0
fi
if [ -z "${SCRIPT}" ]
then
  [ ${ANDROID_AUTO} -eq 1 ] && start_android_auto
  echo "nothing to start"
  exit 0
fi

if [ ${ANDROID_AUTO} -eq 1 ]
then
  AA_TEXT="OPEN WIRELESS ANDROID AUTO?\n\nINSTALL IT, CHANGE ITS SETTINGS\nOR UNINSTALL IT"
  if [ -f "${DIR}/aio-tweaks.started" ]
  then
    # The system restarted after the tweaks and the drive is still plugged in
    ask "${AA_TEXT}" "OPEN" "OTHER" && start_android_auto
    ask "INSTALL THE TWEAKS ON THIS USB DRIVE AGAIN?\n\nKEEP THE IGNITION ON AND THE USB DRIVE\nPLUGGED IN UNTIL THE SYSTEM RESTARTS" "INSTALL" "CANCEL" || exit 0
  elif ! ask "INSTALL THE TWEAKS ON THIS USB DRIVE?\n\nWIRELESS ANDROID AUTO COMES AFTER THE RESTART.\nCHOOSE OTHER TO OPEN IT NOW." "INSTALL" "OTHER"
  then
    ask "${AA_TEXT}" "OPEN" "CANCEL" && start_android_auto
    exit 0
  fi
else
  ask "${TEXT}" "INSTALL" "CANCEL" || exit 0
fi

wait_for_android_auto
[ ${ANDROID_AUTO} -eq 1 ] && : > "${DIR}/aio-tweaks.started"
# tweaks.sh does not have to ask the same question again
AIO_CONFIRMED=1
export AIO_CONFIRMED
sh "${SCRIPT}"
echo "=== $(date) finished with ${?}"
