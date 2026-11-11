# cloudinit.tf: the first boot, decoded as cloud-init reads it: our keys in and no password, the
# volume mounted by its label, Docker installed.

mock_provider "digitalocean" {}

mock_provider "cloudflare" {
  source = "./test/mocks"
}

variables {
  tokens = { digitalocean = "dop_v1_test", cloudflare = "cf_test" }
  ssh = {
    keys    = ["ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGq alice@laptop", "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIBo bob@laptop"]
    sources = ["203.0.113.7/32"]
  }
}

run "is_cloud_config" {
  command = plan

  assert {
    condition     = startswith(local.cloudinit, "#cloud-config\n")
    error_message = "cloud-init reads the file as cloud-config only after its #cloud-config line."
  }
}

run "lets_only_our_keys_in_without_a_password" {
  command = plan

  assert {
    condition = yamldecode(local.cloudinit).ssh_authorized_keys == [
      "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGq alice@laptop",
      "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIBo bob@laptop",
    ]
    error_message = "Each of SSH_PUBLIC_KEYS, and only those, must be let in."
  }

  assert {
    condition     = yamldecode(local.cloudinit).ssh_pwauth == false
    error_message = "Password logins must be off."
  }
}

run "mounts_the_volume_by_its_label" {
  command = plan

  assert {
    condition     = yamldecode(local.cloudinit).mounts == [["LABEL=data", "/mnt/data", "ext4", "defaults,nofail,discard,noatime", "0", "2"]]
    error_message = "The volume must be mounted at /mnt/data by its label, and never block the boot."
  }
}

run "installs_docker_with_compose" {
  command = plan

  assert {
    condition     = yamldecode(local.cloudinit).packages == ["docker.io", "docker-compose-v2"]
    error_message = "Docker and Compose must be installed from Ubuntu's packages."
  }
}
