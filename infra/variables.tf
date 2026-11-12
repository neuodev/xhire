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

# The services' secrets on the droplet (services.tf writes them to its .env, but the JWKS to its
# own file):
#   postgres  POSTGRES_PASSWORD, Temporal's database user's
#   redis     REDIS_PASSWORD, which Egress and the engine present too
#   livekit   LIVEKIT_API_KEY and LIVEKIT_API_SECRET, which web, the agent and Egress sign with
#   jwks      TEMPORAL_JWKS, the public half of the key that signs TEMPORAL_API_KEY: its JWKS
#             file, base64-encoded (`base64 -i jwks.json`), so the vault holds no JSON
#   wake      WORKER_CONTROLLER_TOKEN, which the Worker Controller presents to the containers
#             Worker's wake endpoint
# The .env quotes each value in single quotes, so none may hold one.
variable "services" {
  description = "The services' secrets on the droplet: Postgres's and Redis's passwords, LiveKit's key, Temporal's JWKS, the wake token, and the Temporal UI's sign-in."
  type = object({
    postgres = string
    redis    = string
    livekit = object({
      key    = string
      secret = string
    })
    jwks = string
    wake = string
    temporal = object({
      # The username and password nginx asks for at temporal-ui.xhire.net.
      ui = object({
        user     = string
        password = string
      })
    })
  })
  sensitive = true

  validation {
    condition = alltrue([
      for value in [var.services.postgres, var.services.redis, var.services.livekit.key, var.services.livekit.secret, var.services.jwks, var.services.wake, var.services.temporal.ui.user, var.services.temporal.ui.password] :
      value != "" && !strcontains(value, "'")
    ])
    error_message = "Each of the services' settings must be set, and none may hold a single quote."
  }

  # The htpasswd file nginx checks the Temporal UI's sign-in against is `user:hash`, one per line.
  validation {
    condition     = !strcontains(var.services.temporal.ui.user, ":")
    error_message = "TEMPORAL_UI_USER may not hold a colon, which ends a username in htpasswd."
  }

  validation {
    condition     = can(jsondecode(base64decode(var.services.jwks)).keys)
    error_message = "TEMPORAL_JWKS must be a JWKS file ({\"keys\":[…]}) encoded as base64: `base64 -i jwks.json`."
  }
}

# R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY: an R2 API token with Object Read & Write on `xhire`,
# which Temporal archives closed workflows into (and which holds this state, too).
variable "r2" {
  description = "An R2 API token on the xhire bucket, for Temporal's archive."
  type = object({
    key    = string
    secret = string
  })
  sensitive = true
}

# A pull credential for Cloudflare's registry, where our Temporal image is, made by wrangler for
# each plan and good for an hour: the droplet logs in with it only while it pulls.
variable "registry" {
  description = "A short-lived credential to pull from Cloudflare's registry."
  type = object({
    username = string
    password = string
  })
  sensitive = true
}

# Who logs in to the droplet over SSH, the only way in to run it: SSH_PUBLIC_KEYS, public keys
# separated by commas, each may log in as root. SSH is open to every address; the keys alone let
# anyone in.
variable "ssh" {
  description = "The public keys that may log in as root."
  type = object({
    keys = list(string)
  })

  validation {
    condition     = length(var.ssh.keys) > 0
    error_message = "SSH_PUBLIC_KEYS must hold at least one key, or nobody could reach the droplet."
  }
}
