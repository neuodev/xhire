# The SSH keys that may log in as root, kept in step with SSH_PUBLIC_KEYS: the first boot put in
# the keys of its day (cloudinit.tf), and every change since is written here, in place, so a key
# added or taken out of the vault never rebuilds the droplet. A key taken out loses its access at
# the next apply.
#
# DigitalOcean holds a copy of each too, which the droplet is made with (droplet.tf): a droplet
# made without one of DigitalOcean's keys gets a root password, emailed and already expired, which
# forces a change at every login, so no command could run over SSH. With one, root has no
# password at all. The copies only matter at creation: the droplet ignores later changes to them.

# DigitalOcean's copy of each key, named by the start of its hash, as a key's own comment may be
# missing: "ssh-ed25519 AAAA… galal@laptop" → "xhire 3f9a1c2b7d4e".
resource "digitalocean_ssh_key" "root" {
  for_each   = toset(var.ssh.keys)
  name       = "xhire ${substr(sha256(each.value), 0, 12)}"
  public_key = each.value
}

resource "terraform_data" "keys" {
  triggers_replace = sha256(jsonencode(var.ssh.keys))

  connection {
    type  = "ssh"
    host  = digitalocean_droplet.vps.ipv4_address
    user  = "root"
    agent = true
  }

  provisioner "file" {
    content     = "${join("\n", var.ssh.keys)}\n"
    destination = "/root/.ssh/authorized_keys"
  }
}
