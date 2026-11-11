# firewall.tf: SSH only from our addresses, and the ports the services need open to everyone.

mock_provider "digitalocean" {}

mock_provider "cloudflare" {
  source = "./test/mocks"
}

variables {
  tokens = { digitalocean = "dop_v1_test", cloudflare = "cf_test" }
  ssh = {
    keys    = ["ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGq alice@laptop"]
    sources = ["203.0.113.7/32", "198.51.100.0/24"]
  }
}

run "lets_ssh_in_only_from_our_addresses" {
  command = plan

  assert {
    condition = alltrue([
      for rule in digitalocean_firewall.vps.inbound_rule :
      toset(rule.source_addresses) == toset(["203.0.113.7/32", "198.51.100.0/24"])
      if rule.port_range == "22"
    ])
    error_message = "Port 22 must be open only to SSH_SOURCES."
  }

  assert {
    condition     = length([for rule in digitalocean_firewall.vps.inbound_rule : rule if rule.port_range == "22"]) == 1
    error_message = "Port 22 must have exactly one rule."
  }
}

run "opens_each_service_port_to_everyone" {
  command = plan

  assert {
    condition = toset([
      for rule in digitalocean_firewall.vps.inbound_rule : "${rule.port_range}/${rule.protocol}"
      if contains(rule.source_addresses, "0.0.0.0/0") && rule.protocol != "icmp"
      ]) == toset([
      "80/tcp", "443/tcp", "6380/tcp", "7881/tcp", "50000-60000/udp",
    ])
    error_message = "Exactly 80, 443, 6380 and 7881 over TCP, and 50000-60000 over UDP, must be open to everyone."
  }
}

run "lets_everything_out" {
  command = plan

  assert {
    condition = toset([
      for rule in digitalocean_firewall.vps.outbound_rule : rule.protocol
    ]) == toset(["tcp", "udp", "icmp"])
    error_message = "TCP, UDP and ICMP must all be let out."
  }
}
