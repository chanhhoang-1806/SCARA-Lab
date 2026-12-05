import json
import re
import tempfile
import unittest
from pathlib import Path

from build_offline import build_offline
from serve import WebHandler, WebServer


class LauncherTest(unittest.TestCase):
    def test_offline_page_contains_current_tabs_and_source(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / "SCARA Lab.html"
            self.assertEqual(build_offline(output), output.resolve())
            html = output.read_text(encoding="utf-8")

        self.assertIn('data-panel="teaching"', html)
        self.assertIn('data-panel="code"', html)
        self.assertIn('href="?view=charts&amp;run=1"', html)
        modules = json.loads(re.search(
            r'<script type="application/json" id="scara-offline-modules">(.*?)</script>',
            html,
            re.DOTALL,
        ).group(1))
        for module in ("teaching-panel.mjs", "code-progress.mjs", "simulation.mjs"):
            self.assertIn(module, modules)

    def test_http_port_cannot_be_reused_by_another_scara_server(self):
        with WebServer(("127.0.0.1", 0), WebHandler) as first:
            with self.assertRaises(OSError):
                with WebServer(first.server_address, WebHandler):
                    pass
