# dns.tf: one record per host under xhire.net, in its zone, straight to the droplet.

mock_provider "digitalocean" {}

mock_provider "cloudflare" {
  source = "./test/mocks"
}

run "names_livekit_turn_temporal_its_ui_and_redis_under_xhire_net" {
  command = plan

  assert {
    condition = toset([for record in cloudflare_dns_record.vps : record.name]) == toset([
      "livekit.xhire.net", "turn.xhire.net", "temporal.xhire.net", "temporal-ui.xhire.net", "redis.xhire.net",
    ])
    error_message = "There must be a record for livekit, turn, temporal, temporal-ui and redis under xhire.net, and no other."
  }

  assert {
    condition     = alltrue([for record in cloudflare_dns_record.vps : record.zone_id == "023e105f4ecef8ad9ca31a8372d0c353"])
    error_message = "Each record must be in xhire.net's zone."
  }
}

run "points_straight_at_the_droplet_without_proxying" {
  command = plan

  assert {
    condition     = alltrue([for record in cloudflare_dns_record.vps : record.type == "A" && record.proxied == false])
    error_message = "Each record must be an A record, not proxied: Cloudflare's proxy would carry neither UDP nor Redis."
  }
}
