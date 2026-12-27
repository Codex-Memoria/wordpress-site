# Sourced by bin/* scripts: loads WordPress credentials from a private env file,
# so they never land in the repository, argv or the editor's environment.

wp_env_file="${WP_MCP_ENV_FILE:-$HOME/.config/wp-mcp.env}"

# shellcheck source=/dev/null
. "$wp_env_file"

: "${WP_API_URL:?WP_API_URL missing in $wp_env_file}"
: "${WP_API_USERNAME:?WP_API_USERNAME missing in $wp_env_file}"
: "${WP_API_PASSWORD:?WP_API_PASSWORD missing in $wp_env_file}"

export WP_API_URL WP_API_USERNAME WP_API_PASSWORD
