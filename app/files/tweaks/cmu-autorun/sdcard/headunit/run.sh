#!/bin/sh

VERSION=1.4
MYDIR=$(dirname "$(readlink -f "$0")")
SCRIPTPATH=${MYDIR}
ROOT=/tmp/root/.aa

# Wireless Android Auto options.
# These are normally exported by the master run.sh from autorun.conf, but the
# module also runs standalone, so every option falls back to a safe default.
# AA_WIFI=1    -> enable the Wi-Fi (wireless) transport  (wifiTransport)
# AA_CARGPS=1  -> disable the car's GPS, use phone GPS only (carGPS=false)
# AA_REVGPS=1  -> reverse the compass heading            (reverseGPS=true)
# AA_LAUNCH=0  -> do not auto-launch Android Auto on device connect
AA_WIFI=${AA_WIFI:-0}
AA_CARGPS=${AA_CARGPS:-0}
AA_REVGPS=${AA_REVGPS:-0}
AA_LAUNCH=${AA_LAUNCH:-1}

bool() { [ "$1" = "1" ] && printf 'true' || printf 'false'; }

# carGPS defaults to true; the "Disable Car GPS" option turns it off.
if [ "$AA_CARGPS" = "1" ]; then CARGPS=false; else CARGPS=true; fi

conf='{
    "launchOnDevice": '"$(bool "$AA_LAUNCH")"',
    "carGPS": '"$CARGPS"',
    "wifiTransport": '"$(bool "$AA_WIFI")"',
    "reverseGPS": '"$(bool "$AA_REVGPS")"'
}'

# Always refresh the launcher config so autorun.conf selections take effect.
printf "%s" "$conf" > /tmp/root/headunit.json


log_message()
{
	mount -o rw,remount ${MYDIR}
        echo "$*" 1>&2
        echo "$*" >> "${MYDIR}/AIO_log.txt"
        /bin/fsync "${MYDIR}/AIO_log.txt"
	mount -o ro,remount ${MYDIR}
}

show_message()
{
        sleep 5
        killall jci-dialog
        /jci/tools/jci-dialog --info --title="MESSAGE" --text="$*" --no-cancel &
}

mount -o rw,remount ${MYDIR}
mkdir -p ${ROOT}
cp -a ${MYDIR}/* ${ROOT}

chmod 755 ${ROOT}/headunit
chmod 755 ${ROOT}/headunit_libs/libgsth264parse.so
chmod 755 ${ROOT}/headunit_libs/libmfw_gst_isink.so
mount -o ro,remount ${MYDIR}

cd ${ROOT}
pkill check-usb.sh
nohup ./check-usb.sh >/dev/null 2>&1 &
sleep 1

if [ "$AA_WIFI" = "1" ]; then
  TRANSPORT="USB/WIFI"
else
  TRANSPORT="USB"
fi
show_message "CMU-AUTORUN: Start autorun-headunit-${VERSION} ${TRANSPORT}"
sleep 4
killall jci-dialog

nohup ./headunit-wrapper.start >/dev/null 2>&1 &
