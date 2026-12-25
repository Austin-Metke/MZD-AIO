# Ethernet SSH

Opens **wired** SSH access to the CMU over a USB-Ethernet dongle — no Wi-Fi AP
required. It loads the common dongle drivers, brings the interface up with a
static IP, opens the firewall and starts an `sshd`.

This is temporary: nothing on the CMU's filesystem is changed, so a reboot
reverts everything. Enable it from `autorun.conf` with `RUN_SSH_ETH=1`.

## Connect

- CMU IP: `192.168.42.1`
- Set your laptop's Ethernet NIC to a static `192.168.42.2` / `255.255.255.0`
- Key auth: `ssh -p 24000 -i mazda-ssh cmu@192.168.42.1`
- Password: `ssh -p 24000 root@192.168.42.1` (password: `jci`)

`mazda-ssh` is the private key shipped in this directory.

## Notes

- Tested dongle chipsets: ASIX AX88772 / AX88179, RTL8152, CDC-Ether.
- If no dongle is detected the script shows a dialog and exits without changes.
- The CMU re-applies its own firewall a short while after boot, so the firewall
  is re-opened a couple of times in the background.
