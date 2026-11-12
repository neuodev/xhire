# keys.tf: the droplet's SSH keys are written again exactly when SSH_PUBLIC_KEYS changes.

mock_provider "digitalocean" {}

mock_provider "cloudflare" {
  source = "./test/mocks"
}

run "gives_digitalocean_a_copy_of_each_key" {
  command = plan

  assert {
    condition     = [for key in digitalocean_ssh_key.root : key.public_key] == ["ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGq galal@laptop"]
    error_message = "DigitalOcean must hold each of SSH_PUBLIC_KEYS, and nothing else."
  }

  assert {
    condition     = [for key in digitalocean_ssh_key.root : key.name] == ["xhire ${substr(sha256("ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGq galal@laptop"), 0, 12)}"]
    error_message = "Each copy must be named by the start of its key's hash."
  }
}

run "makes_the_droplet_with_them_so_root_has_no_password" {
  command = plan

  override_resource {
    target          = digitalocean_ssh_key.root
    override_during = plan
    values = {
      fingerprint = "03:16:e5:b5:90:89:6e:9a:ba:5e:e2:0d:39:8c:35:d7"
    }
  }

  assert {
    condition     = digitalocean_droplet.vps.ssh_keys == toset(["03:16:e5:b5:90:89:6e:9a:ba:5e:e2:0d:39:8c:35:d7"])
    error_message = "The droplet must be made with DigitalOcean's keys, or root gets an expired password."
  }
}

run "writes_the_keys_again_when_they_change" {
  command = plan

  assert {
    condition     = terraform_data.keys.triggers_replace == sha256(jsonencode(["ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGq galal@laptop"]))
    error_message = "The keys must be written again when, and only when, SSH_PUBLIC_KEYS changes."
  }
}
