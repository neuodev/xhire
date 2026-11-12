# variables.tf: no SSH keys, which would lock everyone out, and services' secrets that are empty
# or would break the .env's quoting, or the Temporal UI's htpasswd, are refused before anything is
# planned.

mock_provider "digitalocean" {}

mock_provider "cloudflare" {
  source = "./test/mocks"
}

run "refuses_no_keys" {
  command = plan

  variables {
    ssh = { keys = [] }
  }

  expect_failures = [var.ssh]
}

run "refuses_a_secret_with_a_single_quote" {
  command = plan

  variables {
    services = {
      postgres = "it's-a-password"
      redis    = "redis-password"
      livekit  = { key = "APIk3y", secret = "livekit-secret" }
      jwks     = "eyJrZXlzIjpbXX0="
      wake     = "wake-token"
      temporal = { ui = { user = "galal", password = "ui-password" } }
    }
  }

  expect_failures = [var.services]
}

run "refuses_an_empty_secret" {
  command = plan

  variables {
    services = {
      postgres = "postgres-password"
      redis    = ""
      livekit  = { key = "APIk3y", secret = "livekit-secret" }
      jwks     = "eyJrZXlzIjpbXX0="
      wake     = "wake-token"
      temporal = { ui = { user = "galal", password = "ui-password" } }
    }
  }

  expect_failures = [var.services]
}

run "refuses_an_empty_temporal_ui_password" {
  command = plan

  variables {
    services = {
      postgres = "postgres-password"
      redis    = "redis-password"
      livekit  = { key = "APIk3y", secret = "livekit-secret" }
      jwks     = "eyJrZXlzIjpbXX0="
      wake     = "wake-token"
      temporal = { ui = { user = "galal", password = "" } }
    }
  }

  expect_failures = [var.services]
}

run "refuses_a_temporal_ui_user_with_a_colon" {
  command = plan

  variables {
    services = {
      postgres = "postgres-password"
      redis    = "redis-password"
      livekit  = { key = "APIk3y", secret = "livekit-secret" }
      jwks     = "eyJrZXlzIjpbXX0="
      wake     = "wake-token"
      temporal = { ui = { user = "galal:admin", password = "ui-password" } }
    }
  }

  expect_failures = [var.services]
}

run "refuses_a_jwks_not_in_base64" {
  command = plan

  variables {
    services = {
      postgres = "postgres-password"
      redis    = "redis-password"
      livekit  = { key = "APIk3y", secret = "livekit-secret" }
      jwks     = "{\"keys\":[]}"
      wake     = "wake-token"
      temporal = { ui = { user = "galal", password = "ui-password" } }
    }
  }

  expect_failures = [var.services]
}

run "refuses_base64_that_is_no_jwks" {
  command = plan

  variables {
    services = {
      postgres = "postgres-password"
      redis    = "redis-password"
      livekit  = { key = "APIk3y", secret = "livekit-secret" }
      # {}, base64-encoded: JSON, but with no keys.
      jwks     = "e30="
      wake     = "wake-token"
      temporal = { ui = { user = "galal", password = "ui-password" } }
    }
  }

  expect_failures = [var.services]
}

run "takes_keys_and_secrets" {
  command = plan
}
