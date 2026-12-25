#!/bin/sh
# aio-start.sh - started by the car itself when the USB drive is plugged in.
#
# The name of the .up file next to this script is a small command that the
# Mazda Connect update scanner runs. This way of starting an installer without
# a keyboard comes from TouchTune by Miatafy, Copyright (C) 2026 Miatafy,
# GPL-3.0-or-later, https://github.com/Miatafy/TouchTune
DIR=$(dirname "$(readlink -f "$0")")
DIALOG=${AIO_DIALOG:-/jci/tools/jci-dialog}
GUARD=${AIO_GUARD:-/tmp/aio-start.guard}
AUTORUN=${AIO_AUTORUN:-/tmp/mnt/data_persist/dev/bin/autorun}

# The scanner can run the command more than once
mkdir "${GUARD}" 2>/dev/null || exit 0
trap 'rmdir "${GUARD}" 2>/dev/null' 0

mount -o rw,remount "${DIR}" 2>/dev/null
# The scanner waits for the output of the command, send it to the USB drive
: >> "${DIR}/aio-start.log" 2>/dev/null && exec >> "${DIR}/aio-start.log" 2>&1 || exec > /dev/null 2>&1
echo "=== $(date) started from ${DIR}"

if [ -f "${DIR}/tweaks.sh" ]
then
  SCRIPT="${DIR}/tweaks.sh"
  TEXT="INSTALL THE CHANGES ON THIS USB DRIVE?\n\nKEEP THE IGNITION ON AND THE USB DRIVE\nPLUGGED IN UNTIL THE SYSTEM RESTARTS"
elif [ -f "${DIR}/run.sh" ]
then
  if [ -f "${AUTORUN}" ]
  then
    echo "autorun is installed and starts run.sh itself"
    exit 0
  fi
  SCRIPT="${DIR}/run.sh"
  TEXT="START THE MODS ON THIS USB DRIVE?"
else
  echo "nothing to start"
  exit 0
fi

killall -q jci-dialog
"${DIALOG}" --confirm --title="MZD-AIO" --text="${TEXT}" --ok-label="INSTALL" --cancel-label="CANCEL"
CHOICE=$?
echo "dialog answer ${CHOICE}"
# Only 0 is INSTALL. A dialog that failed is not a yes.
[ ${CHOICE} -eq 0 ] || exit 0

# tweaks.sh does not have to ask the same question again
AIO_CONFIRMED=1
export AIO_CONFIRMED
sh "${SCRIPT}"
echo "=== $(date) finished with ${?}"
