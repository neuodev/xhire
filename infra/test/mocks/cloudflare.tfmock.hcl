# Cloudflare as the tests see it: xhire.net's zone, by its id, so dns.tf has a zone to put its
# records in without reaching Cloudflare.
mock_data "cloudflare_zone" {
  defaults = {
    zone_id = "023e105f4ecef8ad9ca31a8372d0c353"
  }
}
