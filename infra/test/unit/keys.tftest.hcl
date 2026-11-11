# keys.tf: the droplet's SSH keys are written again exactly when SSH_PUBLIC_KEYS changes.

mock_provider "digitalocean" {}

mock_provider "cloudflare" {
  source = "./test/mocks"
}

run "writes_the_keys_again_when_they_change" {
  command = plan

  assert {
    condition     = terraform_data.keys.triggers_replace == sha256(jsonencode(["ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGq alice@laptop"]))
    error_message = "The keys must be written again when, and only when, SSH_PUBLIC_KEYS changes."
  }
}
