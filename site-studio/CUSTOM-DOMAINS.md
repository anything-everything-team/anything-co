# Connect a domain you own

The Cloudflare account operator connects domains in the same Cloudflare account that
manages the Worker. Publish the site or shop first and copy its slug from the
address following /s/. In the account that owns the DNS zone, open Workers & Pages
and select sitestudio or shops. Under Settings → Domains & Routes, add your hostname
as a Custom Domain. Add a Worker text variable named CUSTOM_HOSTS containing a JSON
object that maps the exact lowercase hostname to its published slug, for example
{"www.example.com":"maple-club"}. Open the custom domain and check its homepage and,
for Site Studio, at least one page from its menu.

Make the hostname-to-slug mapping only for a domain you control and a publication
you have verified. Remove both the mapping and the Cloudflare route before
transferring or deleting a connected publication. Use the original private edit
link on the workers.dev address for publishing changes.
