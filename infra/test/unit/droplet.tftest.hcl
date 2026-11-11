# droplet.tf: the droplet's size and place, and its volume. Plans only: nothing reaches
# DigitalOcean, and nothing is made that `prevent_destroy` would then refuse to clean up.

mock_provider "digitalocean" {}

mock_provider "cloudflare" {
  source = "./test/mocks"
}

variables {
  tokens = { digitalocean = "dop_v1_test", cloudflare = "cf_test" }
  ssh = {
    keys    = ["ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGq alice@laptop"]
    sources = ["203.0.113.7/32"]
  }
}

run "runs_in_frankfurt_on_2_vcpu_and_4_gb" {
  command = plan

  assert {
    condition     = digitalocean_droplet.vps.region == "fra1"
    error_message = "The droplet must run in Frankfurt, beside our containers."
  }

  assert {
    condition     = digitalocean_droplet.vps.size == "s-2vcpu-4gb"
    error_message = "The droplet must have 2 vCPU and 4 GB."
  }

  assert {
    condition     = digitalocean_droplet.vps.image == "ubuntu-24-04-x64"
    error_message = "The droplet must boot Ubuntu 24.04."
  }
}

run "keeps_its_data_on_a_volume_in_the_same_region" {
  command = plan

  assert {
    condition     = digitalocean_volume.data.region == digitalocean_droplet.vps.region
    error_message = "The volume must be where the droplet is, or it could not be attached."
  }

  assert {
    condition     = digitalocean_volume.data.size == 10
    error_message = "The volume must hold 10 GiB."
  }

  assert {
    condition     = digitalocean_volume.data.initial_filesystem_label == "data"
    error_message = "The volume's filesystem must be labelled `data`, which the first boot mounts."
  }
}

run "boots_with_cloudinit" {
  command = plan

  assert {
    condition     = digitalocean_droplet.vps.user_data == local.cloudinit
    error_message = "The droplet's first boot must be cloudinit.tf's."
  }
}
