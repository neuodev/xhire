# firewall.tf: SSH and the ports the services need, open to everyone, and nothing else.

mock_provider "digitalocean" {}

mock_provider "cloudflare" {
  source = "./test/mocks"
}

run "opens_ssh_and_each_service_port_to_everyone" {
  command = plan

  assert {
    condition = toset([
      for rule in digitalocean_firewall.vps.inbound_rule : "${rule.port_range}/${rule.protocol}"
      if toset(rule.source_addresses) == toset(["0.0.0.0/0", "::/0"]) && rule.protocol != "icmp"
      ]) == toset([
      "22/tcp", "80/tcp", "443/tcp", "6380/tcp", "7881/tcp", "3478/udp", "50000-60000/udp",
    ])
    error_message = "Exactly 22, 80, 443, 6380 and 7881 over TCP, and 3478 and 50000-60000 over UDP, must be open to everyone."
  }

  assert {
    condition     = length([for rule in digitalocean_firewall.vps.inbound_rule : rule if rule.port_range == "22"]) == 1
    error_message = "Port 22 must have exactly one rule."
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
