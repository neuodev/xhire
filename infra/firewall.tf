# What may reach the droplet, and from where. Everything else is dropped before it gets there.
#
# SSH only from our own addresses (var.ssh.sources). The rest is open to everyone, as candidates,
# Cloudflare's containers and Let's Encrypt come from addresses we cannot list; each service
# behind it checks its own credentials over TLS.

locals {
  # Any address, IPv4 and IPv6.
  everywhere = ["0.0.0.0/0", "::/0"]

  # SSH's port.
  ssh = "22"

  # What the droplet serves to everyone, each a port or a range:
  #   http     80/tcp       Let's Encrypt's HTTP challenge, for the TLS certificates
  #   https    443/tcp      wss://livekit.xhire.net, and Temporal's gRPC and HTTP APIs
  #   redis    6380/tcp     Redis over TLS, for Egress and the engine
  #   ice      7881/tcp     LiveKit's media over TCP, when a network blocks UDP
  #   media    50000-60000  LiveKit's media over UDP, one port per stream
  #            /udp
  open = {
    http  = { protocol = "tcp", ports = "80" }
    https = { protocol = "tcp", ports = "443" }
    redis = { protocol = "tcp", ports = "6380" }
    ice   = { protocol = "tcp", ports = "7881" }
    media = { protocol = "udp", ports = "50000-60000" }
  }
}

resource "digitalocean_firewall" "vps" {
  name        = "xhire"
  droplet_ids = [digitalocean_droplet.vps.id]

  inbound_rule {
    protocol         = "tcp"
    port_range       = local.ssh
    source_addresses = var.ssh.sources
  }

  dynamic "inbound_rule" {
    for_each = local.open
    content {
      protocol         = inbound_rule.value.protocol
      port_range       = inbound_rule.value.ports
      source_addresses = local.everywhere
    }
  }

  # Ping and traceroute, to measure the path to the droplet (mtr from a container).
  inbound_rule {
    protocol         = "icmp"
    source_addresses = local.everywhere
  }

  # Out, anything: image pulls, R2, Let's Encrypt, and LiveKit's media to every participant.
  outbound_rule {
    protocol              = "tcp"
    port_range            = "all"
    destination_addresses = local.everywhere
  }

  outbound_rule {
    protocol              = "udp"
    port_range            = "all"
    destination_addresses = local.everywhere
  }

  outbound_rule {
    protocol              = "icmp"
    destination_addresses = local.everywhere
  }
}
