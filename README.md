# Codex Memoria — website

Source of [codex-memoria.fr](https://codex-memoria.fr), the website of Codex Memoria, a French non-profit
(association loi 1901) that builds free software without advertising or tracking.

The site is WordPress 7.1 with a block child theme, a small plugin and page content kept in this repository and
seeded through the REST API, so every change is reviewed, tested and reproducible.

| Folder | What it holds |
|---|---|
| `theme/codex-memoria/` | Block child theme of Twenty Twenty-Five: `theme.json`, templates, parts, patterns, self-hosted fonts. Mirrored to [Codex-Memoria/wordpress-theme](https://github.com/Codex-Memoria/wordpress-theme). |
| `plugin/codex-memoria-association/` | *Réglages › Association*: the association's email, links and official documents, written into pages as `{{association:key}}`; security headers. |
| `content/` | Pages, posts and settings (`site.json`), applied by `bin/deploy-site`. |
| `tools/site_deploy/` | Deploy and read-only backup tools, Python standard library only. |
| `backups/` | Snapshots of the live site written by `bin/backup-site`. |
| `tests/` | Unit tests and browser gates. |
| `brand/` | Logo sources and identity boards. |
| `lab/` | Docker Compose lab the browser gates run against. |

## Principles the gates enforce

- **Accessibility**: axe-core against WCAG 2.2 AA and best practices, plus 44 px targets, focus-ring contrast,
  French `lang` and 320 px reflow, in light, dark and high-contrast modes, on desktop and phone.
- **Privacy**: no request to another host, no cookie, no local storage except the contrast preference the visitor sets.
- **Security**: security headers on every public page, no account login in any public URL; the deploy tool refuses
  plain HTTP to a remote host and never follows a redirect with credentials.

## Requirements

Python 3.10+, Node.js 20+, PHP 8.1+ (CLI, for linting and unit tests), Docker for the lab.
`npm ci` installs the two development dependencies, `axe-core` and `playwright-core`.

## Checks

```sh
bin/test                 # Python, Node and PHP unit tests, PHP lint, JSON validity
npm run a11y             # one browser gate; every gate is listed in package.json
```

The browser gates target `http://localhost:8089` by default and take another base URL as first argument.

## Lab

```sh
docker compose -f lab/compose.yml up -d
lab_wp() { docker compose -f lab/compose.yml exec -T cli wp "$@"; }
lab_wp core install --url=http://localhost:8089 --title="Codex Memoria" \
  --admin_user=admin --admin_password=admin --admin_email=admin@example.org --skip-email
lab_wp language core install fr_FR
lab_wp theme activate codex-memoria
lab_wp plugin activate codex-memoria-association
lab_wp option update codex_memoria_association --format=json < tests/fixtures/association-lab.json
lab_wp user application-password create admin lab --porcelain   # prints the password for lab/lab.env
```

`lab/lab.env` (ignored by git) gives the tools the lab's REST credentials:

```sh
export WP_API_URL="http://localhost:8089/wp-json/"
export WP_API_USERNAME="admin"
export WP_API_PASSWORD="<application password printed above>"
```

Then seed the lab with `WP_MCP_ENV_FILE=lab/lab.env bin/deploy-site --overwrite`. The post navigation gate needs
two published posts: add one with `lab_wp post create --post_status=publish --post_title="Lab post"`.

## Release

```sh
bin/package-theme        # dist/codex-memoria.zip, for Appearance › Themes › Add › Upload
bin/package-plugin       # dist/codex-memoria-association.zip, for Plugins › Add › Upload
bin/deploy-site          # seeds the live site; --overwrite rewrites published pages and posts
bin/backup-site          # snapshots the live site into backups/
bin/publish-theme        # mirrors theme/codex-memoria to Codex-Memoria/wordpress-theme
```

The tools read the live site's REST credentials (an application password) from `~/.config/wp-mcp.env`, never
from the command line; `WP_MCP_ENV_FILE` points them elsewhere.

## Licences

Code under the [GNU Affero General Public License v3.0](LICENSE). Site texts under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Fonts under the SIL Open Font License, icons
from Phosphor under the MIT licence: see the licence files next to them in `theme/codex-memoria/`.
