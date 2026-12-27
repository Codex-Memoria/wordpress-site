"""How functions.php hands the contrast toggle's script modules to WordPress."""

import json
import re
import subprocess
import unittest
from pathlib import Path

THEME = Path(__file__).parents[1] / "theme" / "codex-memoria"
SCRIPTS = THEME / "assets" / "js"
THEME_URI = "https://example.test/wp-content/themes/codex-memoria"
ENTRY = "contrast-toggle.js"
RELATIVE_IMPORT = re.compile(r"^import [^;]+ from '\./(?P<file>[\w-]+\.js)';$", re.M)
# Loads functions.php with the WordPress functions it calls at load time and when it enqueues the modules.
MODULES_PHP = """<?php
namespace {
	define( 'ABSPATH', __DIR__ );
	$modules = array();
	function add_action( ...$args ) {}
	function add_filter( ...$args ) {}
	function get_stylesheet_directory() { return dirname( $GLOBALS['argv'][1] ); }
	function get_stylesheet_directory_uri() { return 'https://example.test/wp-content/themes/codex-memoria'; }
	function wp_register_script_module( $id, $src, $deps, $version ) { $GLOBALS['modules'][ $id ] = compact( 'src', 'deps', 'version' ) + array( 'enqueued' => false ); }
	function wp_enqueue_script_module( $id ) { $GLOBALS['modules'][ $id ]['enqueued'] = true; }
	require $argv[1];
	\\CodexMemoria\\enqueue_contrast_toggle();
	echo json_encode( $modules );
}
"""


def handed_modules() -> dict[str, dict]:
    result = subprocess.run(["php", "--", str(THEME / "functions.php")], input=MODULES_PHP, capture_output=True, text=True, check=True)
    return json.loads(result.stdout)


def imports_of(file: str) -> list[str]:
    return RELATIVE_IMPORT.findall((SCRIPTS / file).read_text(encoding="utf-8"))


def module_graph(entry: str) -> set[str]:
    """Every file the entry reaches through its relative imports, itself included."""
    seen: set[str] = set()
    pending = [entry]
    while pending:
        file = pending.pop()
        if file not in seen:
            seen.add(file)
            pending.extend(imports_of(file))
    return seen


def url(file: str) -> str:
    return f"{THEME_URI}/assets/js/{file}"


class ContrastModulesTest(unittest.TestCase):
    def test_versions_every_module_of_the_toggle_with_its_own_file(self) -> None:
        # A browser that kept an old submodule beside a new entry would break the module graph.
        modules = {module["src"]: module for module in handed_modules().values()}

        self.assertEqual(set(modules), {url(file) for file in module_graph(ENTRY)})
        for file in module_graph(ENTRY):
            with self.subTest(file):
                self.assertEqual(modules[url(file)]["version"], str((SCRIPTS / file).stat().st_mtime_ns // 1_000_000_000))

    def test_maps_each_imported_url_to_its_registered_module(self) -> None:
        # The browser resolves a relative import to the file's URL, which the import map then sends to its ?ver URL.
        modules = handed_modules()

        for file in module_graph(ENTRY) - {ENTRY}:
            with self.subTest(file):
                self.assertEqual(modules[url(file)]["src"], url(file))
                self.assertFalse(modules[url(file)]["enqueued"])

    def test_declares_the_imports_of_each_module_as_its_dependencies(self) -> None:
        modules = {module["src"]: module for module in handed_modules().values()}

        for file in module_graph(ENTRY):
            with self.subTest(file):
                self.assertEqual(sorted(modules[url(file)]["deps"]), sorted(url(imported) for imported in imports_of(file)))

    def test_enqueues_the_entry_alone(self) -> None:
        enqueued = [module["src"] for module in handed_modules().values() if module["enqueued"]]

        self.assertEqual(enqueued, [url(ENTRY)])


if __name__ == "__main__":
    unittest.main()
