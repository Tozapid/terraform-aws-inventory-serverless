# Card links, as in cloudfront.tf of the module.
resource "aws_cloudfront_function" "routes" {
  provider = aws.global
  name     = "${var.name}-routes"
  runtime  = "cloudfront-js-2.0"
  publish  = true
  comment  = "Serve the inventory shell for direct card links."
  code     = file("${path.module}/../cloudfront/routes.js")
}

moved {
  from = module.inventory.aws_cloudfront_function.routes
  to   = aws_cloudfront_function.routes
}
