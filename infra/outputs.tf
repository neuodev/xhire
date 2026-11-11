# What `pnpm infra output` shows once the VPS is up.

output "ip" {
  description = "The droplet's public IPv4 address, which SSH and every host reach."
  value       = digitalocean_droplet.vps.ipv4_address
}

output "hosts" {
  description = "The VPS's hosts under xhire.net."
  value       = [for record in cloudflare_dns_record.vps : record.name]
}
