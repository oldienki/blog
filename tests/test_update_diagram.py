import importlib.machinery
import importlib.util
import tempfile
import tomllib
import unittest
from pathlib import Path
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPT_PATH = REPO_ROOT / "update-diagram"


def load_module():
    loader = importlib.machinery.SourceFileLoader("update_diagram", str(SCRIPT_PATH))
    spec = importlib.util.spec_from_loader("update_diagram", loader)
    assert spec is not None
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


class TestUpdateDiagram(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.mod = load_module()

    # --- Happy Path ---

    def test_cyrillic_detection_and_header_parsing(self):
        self.assertTrue(self.mod.has_cyrillic("flowchart LR\n  A[Датчик] --> B[UART]"))
        self.assertFalse(self.mod.has_cyrillic("flowchart LR\n  A[Sensor] --> B[UART]"))
        self.assertEqual(
            self.mod.detect_mermaid_header("flowchart LR\n  A --> B"),
            "flowchart",
        )
        self.assertTrue(self.mod.supports_beautiful_mermaid("sequenceDiagram\n  A->>B: Hi"))
        self.assertFalse(self.mod.supports_beautiful_mermaid("packet-beta\n0-15: Port"))

    def test_parse_agy_json_raw_and_fenced(self):
        raw = '{"en": "flowchart LR\\n  A[Sensor]", "es": "flowchart LR\\n  A[Sensor]"}'
        parsed = self.mod.parse_agy_json(raw)
        self.assertEqual(parsed["en"], "flowchart LR\n  A[Sensor]")
        self.assertEqual(parsed["es"], "flowchart LR\n  A[Sensor]")

        fenced = 'Here is the translation:\n```json\n{"en": "graph TD\\n  A[One]", "es": "graph TD\\n  A[Uno]"}\n```\n'
        parsed2 = self.mod.parse_agy_json(fenced)
        self.assertEqual(parsed2["en"], "graph TD\n  A[One]")
        self.assertEqual(parsed2["es"], "graph TD\n  A[Uno]")

    def test_cyrillic_diagram_translates_renders_caches_and_preserves_manual_edit(self):
        with tempfile.TemporaryDirectory() as tmp:
            diag_dir = Path(tmp)
            toml_path = diag_dir / "uart-flow.toml"
            toml_path.write_text(
                'caption = true\nsource = """\nflowchart LR\n  A[Датчик] --> B[UART]\n"""\n',
                encoding="utf-8",
            )

            translate_calls = []

            def fake_translate(source, **_kwargs):
                translate_calls.append(source)
                return {
                    "en": "flowchart LR\n  A[Sensor] --> B[UART]",
                    "es": "flowchart LR\n  A[Sensor ES] --> B[UART]",
                }

            with mock.patch.object(self.mod, "translate_source", side_effect=fake_translate):
                status1 = self.mod.process_diagram(toml_path)
                self.assertEqual(status1, "updated")
                self.assertEqual(len(translate_calls), 1)

                data1 = tomllib.loads(toml_path.read_text(encoding="utf-8"))
                self.assertEqual(data1["caption"], True)
                self.assertEqual(data1["renderer"], "beautiful")
                self.assertIn("source_sha256", data1)
                self.assertEqual(set(data1["translation"].keys()), {"en", "es"})
                self.assertEqual(set(data1["svg"].keys()), {"ru", "en", "es"})
                self.assertIn("Датчик", data1["svg"]["ru"])
                self.assertIn("Sensor", data1["svg"]["en"])
                self.assertIn("Sensor ES", data1["svg"]["es"])
                self.assertIn('id="d-uart-flow-svg"', data1["svg"]["ru"])

                # Second run with no changes must skip without translating or re-rendering
                status2 = self.mod.process_diagram(toml_path)
                self.assertEqual(status2, "skipped")
                self.assertEqual(len(translate_calls), 1)

                # Manual edit to [translation].en must NOT re-translate and must update only en SVG
                data1["translation"]["en"] = "flowchart LR\n  A[Custom Probe] --> B[UART]"
                self.mod.write_diagram_toml(toml_path, data1)
                ru_svg_before = data1["svg"]["ru"]
                es_svg_before = data1["svg"]["es"]

                status3 = self.mod.process_diagram(toml_path)
                self.assertEqual(status3, "updated")
                self.assertEqual(len(translate_calls), 1)

                data3 = tomllib.loads(toml_path.read_text(encoding="utf-8"))
                self.assertIn("Custom Probe", data3["svg"]["en"])
                self.assertEqual(data3["svg"]["ru"], ru_svg_before)
                self.assertEqual(data3["svg"]["es"], es_svg_before)

    # --- Edge Cases ---

    def test_non_cyrillic_diagram_skips_translation_and_writes_default_svg(self):
        with tempfile.TemporaryDirectory() as tmp:
            toml_path = Path(tmp) / "pins.toml"
            toml_path.write_text(
                'source = """\nflowchart LR\n  TX --> RX\n"""\n',
                encoding="utf-8",
            )

            with mock.patch.object(
                self.mod, "translate_source", side_effect=AssertionError("should not translate")
            ):
                status = self.mod.process_diagram(toml_path)
                self.assertEqual(status, "updated")

            data = tomllib.loads(toml_path.read_text(encoding="utf-8"))
            self.assertNotIn("translation", data)
            self.assertEqual(list(data["svg"].keys()), ["default"])
            self.assertIn("TX", data["svg"]["default"])

    def test_header_detection_skips_frontmatter_comments_and_directives(self):
        src = (
            "---\n"
            "title: Packet\n"
            "---\n"
            "%% comment line\n"
            "%%{init: {'theme': 'base'}}%%\n"
            "stateDiagram-v2\n"
            "  [*] --> Ready\n"
        )
        self.assertEqual(self.mod.detect_mermaid_header(src), "statediagram-v2")
        self.assertTrue(self.mod.supports_beautiful_mermaid(src))

    def test_browser_flag_forces_docker_themed_svgs(self):
        with tempfile.TemporaryDirectory() as tmp:
            toml_path = Path(tmp) / "forced.toml"
            toml_path.write_text(
                'browser = true\nsource = """\nflowchart LR\n  A --> B\n"""\n',
                encoding="utf-8",
            )

            docker_calls = []

            def fake_docker(source, slug, **_kwargs):
                docker_calls.append((source, slug))
                return (
                    f'<svg id="d-{slug}-l-svg" viewBox="0 0 10 10"><rect/></svg>',
                    f'<svg id="d-{slug}-d-svg" viewBox="0 0 10 10"><rect/></svg>',
                )

            with mock.patch.object(self.mod, "render_with_docker", side_effect=fake_docker):
                status = self.mod.process_diagram(toml_path)
                self.assertEqual(status, "updated")
                self.assertEqual(len(docker_calls), 1)

            data = tomllib.loads(toml_path.read_text(encoding="utf-8"))
            self.assertEqual(data["browser"], True)
            self.assertEqual(data["renderer"], "browser")
            self.assertIn("default", data["svg"]["light"])
            self.assertIn("default", data["svg"]["dark"])

    def test_toml_roundtrip_with_triple_single_quotes_in_svg(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "quotes.toml"
            svg_with_quotes = "<svg><text>'''edge'''</text></svg>"
            payload = {
                "source": "flowchart LR\n  A --> B",
                "source_sha256": "abc",
                "renderer": "beautiful",
                "render_sha256": {"default": "def"},
                "svg": {"default": svg_with_quotes},
            }
            self.mod.write_diagram_toml(path, payload)
            loaded = tomllib.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(loaded["svg"]["default"], svg_with_quotes)

    def test_main_exits_zero_for_missing_or_empty_diagram_dir(self):
        with tempfile.TemporaryDirectory() as tmp:
            empty_dir = Path(tmp) / "empty"
            missing_dir = Path(tmp) / "missing"
            empty_dir.mkdir()
            self.assertEqual(self.mod.main(["--diagram-dir", str(empty_dir)]), 0)
            self.assertEqual(self.mod.main(["--diagram-dir", str(missing_dir)]), 0)

    # --- Negative Cases ---

    def test_negative_missing_source_and_malformed_toml(self):
        with tempfile.TemporaryDirectory() as tmp:
            bad_toml = Path(tmp) / "broken.toml"
            bad_toml.write_text("source = [unclosed", encoding="utf-8")
            self.assertEqual(self.mod.process_diagram(bad_toml), "error")

            no_src = Path(tmp) / "nosrc.toml"
            no_src.write_text("caption = true\n", encoding="utf-8")
            self.assertEqual(self.mod.process_diagram(no_src), "error")

    def test_negative_invalid_agy_json_raises(self):
        with self.assertRaises(ValueError):
            self.mod.parse_agy_json("not json at all")
        with self.assertRaises(ValueError):
            self.mod.parse_agy_json('{"en": "only english"}')

    def test_negative_docker_failure_preserves_original_toml(self):
        with tempfile.TemporaryDirectory() as tmp:
            toml_path = Path(tmp) / "pkt.toml"
            original = 'source = """\npacket-beta\n0-15: Port\n"""\n'
            toml_path.write_text(original, encoding="utf-8")

            with mock.patch.object(
                self.mod,
                "render_with_docker",
                side_effect=RuntimeError("docker daemon not running"),
            ):
                status = self.mod.process_diagram(toml_path)
                self.assertEqual(status, "error")

            self.assertEqual(toml_path.read_text(encoding="utf-8"), original)


if __name__ == "__main__":
    unittest.main()
