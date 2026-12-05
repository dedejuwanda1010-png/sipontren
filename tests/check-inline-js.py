#!/usr/bin/env python3
"""Extract inline script blocks from index.html and ask Node to syntax-check them."""
from html.parser import HTMLParser
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
HTML_FILES = [ROOT / "index.html", ROOT / "wali-online.html"]


class InlineScripts(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.blocks = []
        self.current = None
        self.external = False

    def handle_starttag(self, tag, attrs):
        if tag.lower() != "script":
            return
        attrs = dict(attrs)
        self.external = bool(attrs.get("src"))
        self.current = [] if not self.external else None

    def handle_data(self, data):
        if self.current is not None:
            self.current.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "script":
            if self.current is not None:
                source = "".join(self.current)
                if source.strip():
                    self.blocks.append(source)
            self.current = None
            self.external = False


total_blocks = 0
for html_file in HTML_FILES:
    parser = InlineScripts()
    parser.feed(html_file.read_text(encoding="utf-8"))
    if not parser.blocks:
        raise SystemExit(f"No inline JavaScript blocks found in {html_file.name}.")
    for index, source in enumerate(parser.blocks, start=1):
    with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8") as handle:
            handle.write(source)
            handle.flush()
            result = subprocess.run(
                ["node", "--check", handle.name],
                text=True,
                capture_output=True,
        )
    if result.returncode:
        print(f"Inline script #{index}: SYNTAX ERROR")
        print(result.stderr)
        raise SystemExit(result.returncode)
    print(f"Inline script #{index}: syntax OK")

print(f"Checked {total_blocks} inline script block(s) across {len(HTML_FILES)} HTML files.")
