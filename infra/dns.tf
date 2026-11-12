# The VPS's hosts under xhire.net, each straight to the droplet: livekit.xhire.net,
# turn.xhire.net, temporal.xhire.net, temporal-ui.xhire.net and redis.xhire.net. Not proxied
# through Cloudflare, which would carry only HTTP: LiveKit's media and TURN are UDP, and Redis is
# plain TCP.

locals {
  # Each host the VPS answers, as the name under the domain.
  hosts = ["livekit", "turn", "temporal", "temporal-ui", "redis"]

  # Cloudflare's "automatic" TTL: 300 seconds for a record that is not proxied.
  automatic = 1
}

data "cloudflare_zone" "xhire" {
  filter = {
    name = local.domain
  }
}

resource "cloudflare_dns_record" "vps" {
  for_each = toset(local.hosts)

  zone_id = data.cloudflare_zone.xhire.zone_id
  name    = "${each.key}.${local.domain}"
  type    = "A"
  content = digitalocean_droplet.vps.ipv4_address
  proxied = false
  ttl     = local.automatic
  comment = "The VPS (infra/), managed by Terraform."
}
