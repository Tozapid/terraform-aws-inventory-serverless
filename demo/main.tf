# The public demo: the page of this repository as static files, with no
# server behind it. A private bucket and CloudFront serve web/ as it is;
# demo/web/ stands in for Cognito and the API in the browser of the visitor
# (kit.js, api.js), over the examples of seed/boxes.json. The module of the
# repository is not deployed here. The CI deploys it from this directory.
provider "aws" {
  region = var.region

  default_tags {
    tags = var.tags
  }
}

provider "aws" {
  alias  = "global"
  region = "us-east-1"

  default_tags {
    tags = var.tags
  }
}

data "aws_caller_identity" "current" {}

locals {
  web_bucket = "${var.name}-web-${data.aws_caller_identity.current.account_id}"

  # The version of the page: the newest entry of CHANGELOG.md.
  version = regex("(?m)^## (v[0-9]+\\.[0-9]+\\.[0-9]+)(?:\\s|$)", file("${path.module}/../CHANGELOG.md"))[0]

  # Published on the sign-in page, which shows after a sign-out.
  email    = "admin@example.com"
  password = "Demo-Password-1"

  # The page without the library of Cognito, and with the
  # scripts of the demo before app.js.
  index = replace(
    replace(file("${path.module}/../web/index.html"), "/ *<script src=\"https://cdn\\.jsdelivr\\.net/npm/amazon-cognito[^>]*></script>\\n/", ""),
    "<script src=\"/app.js\"></script>",
    "<script src=\"/demo/kit.js\"></script>\n  <script src=\"/demo/api.js\"></script>\n  <script src=\"/app.js\"></script>",
  )
  index_html = replace(local.index, "</head>", "  <link rel=\"stylesheet\" href=\"/demo/kit.css\">\n</head>")

  # What Settings → Backups says a backup holds.
  backups = { table = true, users = true, files = ["media"], ssm = "/${var.name}/" }

  config_js = join("\n", [
    templatefile("${path.module}/../web/config.js.tftpl", {
      region          = var.region
      user_pool_id    = "static-demo"
      client_id       = "static-demo"
      backup          = jsonencode(false)
      backup_contents = jsonencode(local.backups)
      api_base        = "/api"
      recognition     = true
      demo            = jsonencode({ email = local.email, password = local.password, static = true })
    }),
    "window.STATIC_DEMO = ${jsonencode({
      name       = var.name
      version    = local.version
      repository = "Tozapid/terraform-aws-inventory-serverless"
      email      = local.email
      password   = local.password
      backups    = local.backups
      seed       = jsondecode(file("${path.module}/../seed/boxes.json"))
    })};",
    "",
  ])

  # The photos of the examples, where the API would serve them from.
  example_files = { for file in fileset("${path.module}/../seed/photos", "*.jpg") : "media/seed/photos/${file}" => "${path.module}/../seed/photos/${file}" }

  # Card links are /box/<number>; the page is one index.html.
  viewer_request = [aws_cloudfront_function.routes.arn]

  csp = join("; ", [
    "default-src 'self'",
    # The QR code of two-factor authentication.
    "script-src 'self' https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/",
    # Photos of a visitor are blob: URLs, and the page reads them back to turn them.
    "img-src 'self' blob: data:",
    "connect-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ])
}
