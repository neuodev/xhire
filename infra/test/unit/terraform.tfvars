# What every test plans with, as the vault would give it; a test that needs other values sets
# them in its own `variables` block.

tokens = {
  digitalocean = "dop_v1_test"
  cloudflare   = "cf_test"
}

ssh = {
  keys = ["ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGq galal@laptop"]
}

services = {
  postgres = "postgres-password"
  redis    = "redis-password"
  livekit = {
    key    = "APIk3y"
    secret = "livekit-secret"
  }
  # {"keys":[{"kty":"OKP","crv":"Ed25519","x":"11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo"}]}, base64-encoded.
  jwks = "eyJrZXlzIjpbeyJrdHkiOiJPS1AiLCJjcnYiOiJFZDI1NTE5IiwieCI6IjExcVlBWUt4Q3JmVlNfN1R5V1FIT2c3aGN2UGFwaU1scndJYWFQY0hVUm8ifV19"
  wake = "wake-token"
  temporal = {
    ui = { user = "galal", password = "ui-password" }
  }
}

r2 = {
  key    = "r2-key"
  secret = "r2-secret"
}

registry = {
  username = "v1"
  password = "registry-password"
}
