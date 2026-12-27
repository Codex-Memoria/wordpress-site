# Shadowed parent style variations

Core lists a parent style variation only when the child has no `.json` file of the same basename, in any folder. Each
file here takes the basename of Twenty Twenty-Five variations (`01-evening.json` hides both `styles/01-evening.json` and
`styles/colors/01-evening.json`), so Site Editor > Styles offers no parent palette or font pair: applying one would
replace the Codex palette and fonts, and the slate text colour fails 4.5:1 on its dark backgrounds.

An empty `blockTypes` list makes core skip each file both as a theme variation and as a block style. A parent update
that adds a variation needs a file here too; `tests/test_parent_theme.py` lists the variations of Twenty Twenty-Five 1.5.
