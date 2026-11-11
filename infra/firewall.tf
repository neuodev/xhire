# What may reach the droplet. Everything else is dropped before it gets there.
#
# Each port is open to everyone, as candidates, Cloudflare's containers, Let's Encrypt and our own
# changing addresses cannot be listed; each service behind it checks its own credentials: SSH our
# keys (no password works), the rest over TLS.

locals {
  # Any address, IPv4 and IPv6.
  everywhere = ["0.0.0.0/0", "::/0"]

  # What the droplet serves, each a port or a range:
  #   ssh      22/tcp       SSH, for SSH_PUBLIC_KEYS' keys only
  #   http     80/tcp       Let's Encrypt's HTTP challenge, for the TLS certificates
  #   https    443/tcp      wss://livekit.xhire.net, Temporal's gRPC and HTTP APIs, and TURN over
  #                         TLS (turns:turn.xhire.net:443)
  #   redis    6380/tcp     Redis over TLS, for Egress and the engine
  #   ice      7881/tcp     LiveKit's media over TCP, when a network blocks UDP
  #   turn     3478/udp     LiveKit's TURN and STUN over UDP
  #   media    50000-60000  LiveKit's media over UDP, one port per stream
  #            /udp
  open = {
    ssh   = { protocol = "tcp", ports = "22" }
    http  = { protocol = "tcp", ports = "80" }
    https = { protocol = "tcp", ports = "443" }
    redis = { protocol = "tcp", ports = "6380" }
    ice   = { protocol = "tcp", ports = "7881" }
    turn  = { protocol = "udp", ports = "3478" }
    media = { protocol = "udp", ports = "50000-60000" }
  }
}

resource "digitalocean_firewall" "vps" {
  name        = "xhire"
  droplet_ids = [digitalocean_droplet.vps.id]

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
