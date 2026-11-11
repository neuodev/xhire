# The droplet's first boot, as cloud-init reads it, and only that: droplet.tf ignores later
# changes to it, as applying one would mean rebuilding the droplet. Written as HCL and turned into
# YAML by Terraform, so it is checked like the rest, and no template sits half-YAML in a file.
#
# Everything that runs on Docker reaches the droplet afterwards, in place.

locals {
  # What the first boot does, as cloud-init's keys.
  boot = {
    # Our SSH keys may log in as root; no password may, anywhere.
    ssh_pwauth          = false
    disable_root        = false
    ssh_authorized_keys = var.ssh.keys

    # The data volume, by its filesystem's label, so it is found whatever device name it gets.
    # `nofail` lets the droplet boot even if the volume is missing, instead of hanging in
    # recovery; `discard` hands freed blocks back to the volume's storage.
    mounts = [
      ["LABEL=${local.volume.label}", local.volume.mount, "ext4", "defaults,nofail,discard,noatime", "0", "2"],
    ]

    # Docker with Compose, and buildx, which Compose builds our images (backup) with, from
    # Ubuntu's own packages, once the system is up to date.
    package_update  = true
    package_upgrade = true
    packages        = ["docker.io", "docker-compose-v2", "docker-buildx"]
    runcmd          = [["systemctl", "enable", "--now", "docker"]]
  }

  # The file the droplet is given: cloud-init reads it as cloud-config only after this first line.
  cloudinit = "#cloud-config\n${yamlencode(local.boot)}"
}
