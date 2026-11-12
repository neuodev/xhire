# services.tf: the .env the droplet's services read their secrets from, Temporal's JWKS decoded
# into its file, our Temporal image, and a delivery that runs again exactly when what it delivers
# changes.

mock_provider "digitalocean" {}

mock_provider "cloudflare" {
  source = "./test/mocks"
}

run "writes_each_secret_to_the_env_in_single_quotes" {
  command = plan

  assert {
    condition = local.env == join("", [
      "LIVEKIT_API_KEY='APIk3y'\n",
      "LIVEKIT_API_SECRET='livekit-secret'\n",
      "POSTGRES_PASSWORD='postgres-password'\n",
      "R2_ACCESS_KEY_ID='r2-key'\n",
      "R2_ENDPOINT='https://${local.account}.r2.cloudflarestorage.com'\n",
      "R2_SECRET_ACCESS_KEY='r2-secret'\n",
      "REDIS_PASSWORD='redis-password'\n",
      "TEMPORAL_IMAGE='${local.temporal}'\n",
      "TEMPORAL_UI_PASSWORD='ui-password'\n",
      "TEMPORAL_UI_USER='galal'\n",
      "WORKER_CONTROLLER_TOKEN='wake-token'\n",
    ])
    error_message = "The .env must hold every secret compose.yaml reads, each in single quotes, and nothing else."
  }
}

run "decodes_the_jwks_into_its_own_file" {
  command = plan

  assert {
    condition     = local.jwks == "{\"keys\":[{\"kty\":\"OKP\",\"crv\":\"Ed25519\",\"x\":\"11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo\"}]}"
    error_message = "The JWKS must reach the droplet as the JSON Temporal reads, decoded from the vault's base64."
  }
}

run "pulls_our_temporal_image_from_cloudflares_registry" {
  command = plan

  assert {
    condition     = startswith(local.temporal, "registry.cloudflare.com/${local.account}/temporal:")
    error_message = "Temporal's image must be ours, in Cloudflare's registry on our account."
  }
}

run "delivers_again_when_what_it_delivers_or_the_droplet_changes" {
  command = plan

  override_resource {
    target          = digitalocean_droplet.vps
    override_during = plan
    values = {
      id = "529874103"
    }
  }

  assert {
    condition     = terraform_data.services.triggers_replace.delivery == local.delivery
    error_message = "The delivery must run again when its fingerprint changes."
  }

  assert {
    condition     = terraform_data.services.triggers_replace.droplet == "529874103"
    error_message = "The delivery must run again on a new droplet, which starts with none of it."
  }
}

run "fingerprints_every_file_the_env_the_jwks_and_the_hosts" {
  command = plan

  assert {
    condition = local.delivery == sha256(jsonencode({
      files = { for file in fileset("vps", "**") : file => filesha256("vps/${file}") }
      env   = sha256(local.env)
      jwks  = sha256(local.jwks)
      hosts = ["livekit", "turn", "temporal", "temporal-ui", "redis"]
    }))
    error_message = "The fingerprint must cover each file in vps/, the .env, the JWKS and the certificate's hosts, so a change to any reaches the droplet."
  }
}

run "asks_for_one_certificate_covering_every_host" {
  command = plan

  assert {
    condition = local.certonly == join(" ", [
      "certonly --non-interactive --agree-tos --register-unsafely-without-email",
      "--cert-name vps --expand --keep-until-expiring",
      "-d livekit.xhire.net -d turn.xhire.net -d temporal.xhire.net -d temporal-ui.xhire.net -d redis.xhire.net",
    ])
    error_message = "certbot must ask for one certificate, named vps, covering every host in dns.tf."
  }

  assert {
    condition     = local.certificate == "/mnt/data/letsencrypt/live/vps/fullchain.pem"
    error_message = "The certificate must be kept on the volume, where nginx reads it."
  }
}

run "keeps_the_registry_credential_out_of_the_fingerprint" {
  command = plan

  assert {
    condition     = !strcontains(local.env, "registry-password")
    error_message = "The registry credential, new for every plan, must not run the delivery again."
  }
}
