# The droplet, and the volume that keeps its data.
#
# The droplet is made once and not rebuilt in the course of things: a call in progress would
# drop. Its first boot (cloudinit.tf) only installs Docker and mounts the volume; what runs on it
# later reaches it in place, over SSH. So a change Terraform could only make by rebuilding it (its
# image, its first-boot script, the keys it was made with) is ignored. A rebuild Terraform still
# plans (a new region, a new name) shows as `must be replaced` in the plan, read before it is
# applied. One made on purpose: `pnpm infra plan -- -replace=digitalocean_droplet.vps`.
#
# The data (Temporal's PostgreSQL) lives on the volume, not the droplet's disk: it outlives the
# droplet, and `prevent_destroy` refuses any plan that would delete it.

locals {
  # The droplet's size: 2 vCPU and 4 GB. Redis, Temporal and LiveKit use some 1.5 GB and under one
  # vCPU between them; the rest is room for spikes and the system. Resizing it happens in place.
  size = "s-2vcpu-4gb"

  # Ubuntu 24.04 LTS, supported until 2029; its packages carry Docker and Compose.
  image = "ubuntu-24-04-x64"

  # The data volume: its size, in GiB (Temporal's PostgreSQL, with 90 days of history kept, stays far
  # below it; growing it happens in place), its filesystem's label, and where it is mounted.
  volume = {
    size  = 10
    label = "data"
    mount = "/mnt/data"
  }
}

resource "digitalocean_volume" "data" {
  name                     = "xhire-data"
  region                   = local.region
  size                     = local.volume.size
  initial_filesystem_type  = "ext4"
  initial_filesystem_label = local.volume.label
  description              = "The VPS's data: Temporal's PostgreSQL."

  lifecycle {
    prevent_destroy = true
  }
}

resource "digitalocean_droplet" "vps" {
  name       = "xhire"
  region     = local.region
  size       = local.size
  image      = local.image
  monitoring = true

  # Attached at creation, so the volume is there when the first boot mounts it.
  volume_ids = [digitalocean_volume.data.id]

  user_data = local.cloudinit

  # Made with DigitalOcean's copy of our keys (keys.tf), so root gets no password. A key added or
  # taken out later reaches the droplet in place (keys.tf), so a change here is ignored rather
  # than rebuilding it.
  ssh_keys = [for key in digitalocean_ssh_key.root : key.fingerprint]

  lifecycle {
    ignore_changes = [image, user_data, ssh_keys]
  }
}
