# The SSH keys that may log in as root, kept in step with SSH_PUBLIC_KEYS: the first boot put in
# the keys of its day (cloudinit.tf), and every change since is written here, in place, so a key
# added or taken out of the vault never rebuilds the droplet. A key taken out loses its access at
# the next apply.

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
