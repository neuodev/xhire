# The VPS: one DigitalOcean droplet in Frankfurt that runs Redis, Temporal and LiveKit, its data
# volume, its firewall, and the xhire.net records that point at it. README.md says how to run it.
#
# Run through `pnpm infra plan|apply` (scripts/terraform.ts), never `terraform` alone: that pulls
# every token and key from our vault (production, workspace `infra`) and hands them over as the
# variables in variables.tf and the state bucket's credentials.

terraform {
  required_version = "1.17.2"

  required_providers {
    digitalocean = {
      source  = "digitalocean/digitalocean"
      version = "2.107.0"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "5.28.1"
    }
  }

  # The state, in our private R2 bucket over its S3 API: terraform/vps.tfstate, the key
  # packages/common/src/storage.ts names as `storage.terraform.state` (HCL cannot read it from there,
  # so the two change together). It holds every secret the droplet is given, so it lives where
  # the rest of our secrets' readers already are, and nowhere on a laptop.
  #
  # `use_lockfile` keeps a lock beside it (vps.tfstate.tflock) while a plan or apply runs, so two
  # people never write it at once. The skip_* flags turn off what only AWS has: account lookups,
  # region checks and the checksums R2 does not take.
  backend "s3" {
    bucket = "xhire"
    key    = "terraform/vps.tfstate"
    region = "auto"
    endpoints = {
      s3 = "https://71ff617ac9880739917258ea4cde751b.r2.cloudflarestorage.com"
    }
    use_path_style              = true
    use_lockfile                = true
    skip_credentials_validation = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_metadata_api_check     = true
    skip_s3_checksum            = true
  }
}

provider "digitalocean" {
  token = var.tokens.digitalocean
}

provider "cloudflare" {
  api_token = var.tokens.cloudflare
}

locals {
  # Where the VPS runs: DigitalOcean's Frankfurt, a few milliseconds from Cloudflare's own
  # Frankfurt location, where our agent and Egress containers run beside it.
  region = "fra1"

  # Our domain, whose zone is on Cloudflare: the VPS's hosts are under it (dns.tf).
  domain = "xhire.net"

  # Our Cloudflare account, and R2's S3 API on it, which Temporal archives to and the backups go
  # to (services.tf gives the droplet R2_ENDPOINT). The one place both are written, but for the
  # backend above, which Terraform reads before any local.
  account = "71ff617ac9880739917258ea4cde751b"
  r2      = "https://${local.account}.r2.cloudflarestorage.com"
}
