# What runs on the droplet, delivered in place over SSH: vps/ (the compose file and the services'
# configuration) to /opt/xhire, an .env of their secrets beside it, Temporal's JWKS decoded into
# its own file, then `docker compose up`.
#
# It runs again whenever any of that changes (a file in vps/, an image's tag, a secret in the
# vault), or the droplet is a new one, and only then. Compose then recreates only the services whose configuration changed;
# the rest keep running. SSH authenticates with the key in your SSH agent, one of
# SSH_PUBLIC_KEYS.

locals {
  # Where the droplet keeps the services' files.
  home = "/opt/xhire"

  # Our Temporal image (temporal/), in Cloudflare's registry, at the version temporal/package.json
  # gives: pushed with `pnpm temporal image:push` before it is applied here.
  temporal = "registry.cloudflare.com/${local.account}/temporal:${jsondecode(file("${path.module}/../temporal/package.json")).version}"

  # The .env compose reads vps/compose.yaml's ${…} from, each value in single quotes, which
  # compose takes as written:
  #   TEMPORAL_IMAGE='registry.cloudflare.com/…/temporal:1.32.0-1'
  #   REDIS_PASSWORD='…'
  env = join("", [for name, value in {
    TEMPORAL_IMAGE          = local.temporal
    POSTGRES_PASSWORD       = var.services.postgres
    REDIS_PASSWORD          = var.services.redis
    LIVEKIT_API_KEY         = var.services.livekit.key
    LIVEKIT_API_SECRET      = var.services.livekit.secret
    WORKER_CONTROLLER_TOKEN = var.services.wake
    TEMPORAL_UI_USER        = var.services.temporal.ui.user
    TEMPORAL_UI_PASSWORD    = var.services.temporal.ui.password
    R2_ENDPOINT             = local.r2
    R2_ACCESS_KEY_ID        = var.r2.key
    R2_SECRET_ACCESS_KEY    = var.r2.secret
  } : "${name}='${value}'\n"])

  # Temporal's JWKS (the public key its tokens are checked with), decoded from the vault's base64
  # into the file compose mounts into Temporal: {"keys":[{"kty":"RSA","kid":"…",…}]}.
  jwks = base64decode(var.services.jwks)

  # A fingerprint of everything the droplet is given, so a change to any of it, and only a change,
  # runs the delivery again: each file in vps/ by its hash, the .env, the JWKS, and the hosts the
  # certificate covers.
  delivery = sha256(jsonencode({
    files = { for file in fileset("${path.module}/vps", "**") : file => filesha256("${path.module}/vps/${file}") }
    env   = sha256(local.env)
    jwks  = sha256(local.jwks)
    hosts = local.hosts
  }))

  # The certificate nginx serves, for every host in dns.tf, from Let's Encrypt; kept on the
  # volume. Asking again for the same hosts does nothing until the certificate nears expiry
  # (--keep-until-expiring); asking with a host added or taken out reissues it (--expand). The
  # arguments to certbot, run in its container:
  #   certonly … --cert-name vps -d livekit.xhire.net -d turn.xhire.net …
  certificate = "${local.volume.mount}/letsencrypt/live/vps/fullchain.pem"
  certonly = join(" ", concat(
    ["certonly", "--non-interactive", "--agree-tos", "--register-unsafely-without-email"],
    ["--cert-name", "vps", "--expand", "--keep-until-expiring"],
    flatten([for host in local.hosts : ["-d", "${host}.${local.domain}"]]),
  ))

  # certbot, run once in its service's container: compose's options go after this, then the
  # service's name, then certbot's arguments:
  #   docker compose run --rm --no-deps --entrypoint certbot --publish 80:80 certbot certonly …
  certbot = "docker compose run --rm --no-deps --entrypoint certbot"
}

resource "terraform_data" "services" {
  # What it delivers, and the droplet it delivers to: a new droplet starts with none of it.
  triggers_replace = {
    delivery = local.delivery
    droplet  = digitalocean_droplet.vps.id
  }

  # Let's Encrypt checks each host over port 80 before it issues the certificate: the hosts must
  # already point here, and the firewall let it in.
  depends_on = [cloudflare_dns_record.vps, digitalocean_firewall.vps]

  connection {
    type  = "ssh"
    host  = digitalocean_droplet.vps.ipv4_address
    user  = "root"
    agent = true
  }

  # Waits for the first boot to finish installing Docker, refuses to run without the volume
  # mounted (Postgres would write to the droplet's own disk), and clears the last delivery, so a
  # file taken out of vps/ is gone from the droplet too.
  provisioner "remote-exec" {
    inline = [
      "cloud-init status --wait > /dev/null",
      "mountpoint -q ${local.volume.mount} || { echo '${local.volume.mount} is not mounted'; exit 1; }",
      "mkdir -p ${local.volume.mount}/postgres ${local.volume.mount}/letsencrypt",
      "rm -rf ${local.home} && mkdir -p ${local.home}",
    ]
  }

  provisioner "file" {
    source      = "${path.module}/vps/"
    destination = local.home
  }

  provisioner "file" {
    content     = local.env
    destination = "${local.home}/.env"
  }

  provisioner "file" {
    content     = local.jwks
    destination = "${local.home}/temporal/jwks.json"
  }

  # Pulls the images (ours with the registry's short-lived credential, forgotten right after), and
  # builds ours (backup). When Postgres is already running, backs it up to R2 first, and stops
  # the delivery if that fails: Temporal's schema migrations only go forward. Then brings every
  # service to what compose.yaml says. nginx cannot start without its certificate, so the first
  # delivery gets it before nginx runs, with certbot answering Let's Encrypt on port 80 itself;
  # every later one asks again through nginx, which only does something when the hosts changed.
  # Then nginx restarts, rather than reloads: the delivery replaced /opt/xhire, and a running
  # container's file mounts still show the files it replaced, so only a restart serves the new
  # nginx.conf, htpasswd and certificate. An apply runs only when LiveKit holds no calls
  # (scripts/terraform.ts), so no call's signalling is cut.
  #
  # Before any of it, the Temporal UI's sign-in is written for nginx (nginx/htpasswd), from the
  # .env, the password hashed (Apache's MD5, which nginx reads), never kept in the clear:
  #   TEMPORAL_UI_USER='galal', TEMPORAL_UI_PASSWORD='…' → galal:$apr1$Xy3k…$…
  #
  # The lines run as one script, which goes on past a failing line unless told otherwise: `set -e`
  # stops it at the first, so a failed pull is reported as itself, not as the restart at the end.
  provisioner "remote-exec" {
    inline = [
      "set -e",
      "chmod 600 ${local.home}/.env",
      "cd ${local.home}",
      "set -a && . ./.env && set +a",
      "printf '%s:%s\\n' \"$TEMPORAL_UI_USER\" \"$(printf '%s' \"$TEMPORAL_UI_PASSWORD\" | openssl passwd -apr1 -stdin)\" > nginx/htpasswd",
      "echo '${var.registry.password}' | docker login registry.cloudflare.com --username '${var.registry.username}' --password-stdin",
      "docker compose pull --quiet --ignore-buildable",
      "docker logout registry.cloudflare.com",
      "docker compose build --quiet",
      "if docker compose ps --services --status running | grep -qx postgres; then docker compose run --rm backup once; fi",
      "[ -f ${local.certificate} ] || ${local.certbot} --publish 80:80 certbot ${local.certonly} --standalone",
      "docker compose up --detach --remove-orphans",
      "${local.certbot} certbot ${local.certonly} --webroot -w /var/www/certbot",
      "docker compose restart nginx",
    ]
  }
}
