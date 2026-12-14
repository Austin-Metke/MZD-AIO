#!/bin/sh
## Ethernet SSH
## Brings up a USB-Ethernet dongle, opens the firewall and starts an sshd so you
## can SSH into the CMU over a wired Ethernet connection (no Wi-Fi AP required).
##
## Default connection (static, no DHCP server needed on the car):
##   CMU IP:  192.168.42.1
##   Set your laptop's Ethernet NIC to a static 192.168.42.2 / 255.255.255.0
##   Key auth : ssh -p 24000 -i mazda-ssh cmu@192.168.42.1
##   Password : ssh -p 24000 root@192.168.42.1   (password: jci)

VERSION=1.0
DIR=$(dirname "$(readlink -f "$0")")
CMU_IP=192.168.42.1
SSH_PORT=24000
IPTABLES=/usr/sbin/iptables

show_message()
{
        sleep 5
        killall jci-dialog
        /jci/tools/jci-dialog --info --title="MESSAGE" --text="$*" --no-cancel &
}

# Disable watchdog and allow write access
echo 1 > /sys/class/gpio/Watchdog\ Disable/value
mount -o rw,remount ${DIR}

# Log all stdout/stderr to file
exec > "${DIR}/ethernet-ssh.log" 2>&1
echo "=== Ethernet SSH v${VERSION} start $(date) ==="

PATH=$PATH:/bin:/sbin:/usr/bin:/usr/sbin

# Load common USB-Ethernet dongle drivers if they are available as modules.
# Many are built in; missing modules simply fail quietly.
for m in usbnet asix ax88179_178a cdc_ether r8152 r8150 smsc95xx; do
  modprobe "$m" 2>/dev/null
done

# Find the wired interface created by the dongle. Exclude Wi-Fi and loopback.
ETH=""
i=0
while [ $i -lt 20 ]; do
  ETH=$(ls /sys/class/net 2>/dev/null | grep -E '^(eth|usb)[0-9]' | head -n1)
  [ -n "$ETH" ] && break
  i=$((i + 1))
  sleep 1
done

if [ -z "$ETH" ]; then
  echo "No USB-Ethernet interface found."
  show_message "ETHERNET SSH:\nNo USB-Ethernet dongle detected.\nPlug in the dongle and re-run."
  exit 1
fi
echo "Using interface: ${ETH}"

# Bring the interface up and give it a static IP if it does not have one.
ifconfig "$ETH" up
if ! ifconfig "$ETH" 2>/dev/null | grep -Fq "inet addr:"; then
  ifconfig "$ETH" "$CMU_IP" netmask 255.255.255.0 up
  echo "Assigned static ${CMU_IP} to ${ETH}"
fi

open_firewall()
{
  # Insert accept rules ahead of the CMU's default DROP policy. Covers both the
  # dongle interface and the common SSH ports in case the interface name changes.
  $IPTABLES -I INPUT -i "$ETH" -j ACCEPT 2>/dev/null
  $IPTABLES -I INPUT -p tcp -m multiport --destination-ports 22,${SSH_PORT},36000 -j ACCEPT 2>/dev/null
}

# The CMU re-applies its own firewall a short while after boot, so open it a few
# times to make sure our rules survive.
open_firewall
( sleep 60; open_firewall; sleep 60; open_firewall ) &

# Start our own sshd (password + key auth, root login) on the Ethernet port.
killall sshd 2>/dev/null
sleep 1
/usr/sbin/sshd -p ${SSH_PORT} \
  -o "AuthorizedKeysFile ${DIR}/mazda-ssh.pub" \
  -o "StrictModes no" \
  -f "${DIR}/sshd_config" &

echo "sshd started on ${ETH} ${CMU_IP}:${SSH_PORT}"
/jci/tools/jci-dialog --title="ETHERNET SSH" \
  --text="Wired SSH ready on ${ETH}\n\nssh -p ${SSH_PORT} -i mazda-ssh cmu@${CMU_IP}\n(set your NIC to 192.168.42.2)" \
  --ok-label='OK' --no-cancel &

exit 0
