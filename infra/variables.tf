# What Terraform is given, all of it from our vault (production, workspace `infra`), by
# scripts/terraform.ts. Nothing here is typed in by hand or kept in a tfvars file.

# The API tokens Terraform acts with:
#   digitalocean  DIGITALOCEAN_TOKEN, read and write on the team's project
#   cloudflare    CLOUDFLARE_API_TOKEN, Zone DNS Edit and Zone Read on xhire.net
variable "tokens" {
  description = "API tokens Terraform acts with: DigitalOcean's, and Cloudflare's for xhire.net's DNS."
  type = object({
    digitalocean = string
    cloudflare   = string
  })
  sensitive = true
}

# Who reaches the droplet over SSH, the only way in to run it:
#   keys     SSH_PUBLIC_KEYS, one public key per line: each may log in as root
#   sources  SSH_SOURCES, one address (CIDR) per line: those the firewall lets reach port 22,
#            e.g. 203.0.113.7/32
variable "ssh" {
  description = "The public keys that may log in as root, and the addresses (CIDR) the firewall lets reach SSH."
  type = object({
    keys    = list(string)
    sources = list(string)
  })

  validation {
    condition     = length(var.ssh.keys) > 0
    error_message = "SSH_PUBLIC_KEYS must hold at least one key, or nobody could reach the droplet."
  }

  validation {
    condition     = length(var.ssh.sources) > 0
    error_message = "SSH_SOURCES must hold at least one address, or the firewall would let nobody reach SSH."
  }

  validation {
    condition     = alltrue([for source in var.ssh.sources : can(cidrhost(source, 0))])
    error_message = "Each of SSH_SOURCES must be an address with its prefix length, e.g. 203.0.113.7/32."
  }
}
