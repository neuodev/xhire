# variables.tf: SSH settings that would lock everyone out, or are not addresses, are refused
# before anything is planned.

mock_provider "digitalocean" {}

mock_provider "cloudflare" {
  source = "./test/mocks"
}

variables {
  tokens = { digitalocean = "dop_v1_test", cloudflare = "cf_test" }
}

run "refuses_no_keys" {
  command = plan

  variables {
    ssh = { keys = [], sources = ["203.0.113.7/32"] }
  }

  expect_failures = [var.ssh]
}

run "refuses_no_sources" {
  command = plan

  variables {
    ssh = { keys = ["ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGq alice@laptop"], sources = [] }
  }

  expect_failures = [var.ssh]
}

run "refuses_an_address_without_its_prefix_length" {
  command = plan

  variables {
    ssh = { keys = ["ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGq alice@laptop"], sources = ["203.0.113.7"] }
  }

  expect_failures = [var.ssh]
}

run "takes_keys_and_addresses" {
  command = plan

  variables {
    ssh = { keys = ["ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGq alice@laptop"], sources = ["203.0.113.7/32", "2001:db8::/32"] }
  }
}
