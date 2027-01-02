import hashlib
import importlib.machinery
import importlib.util
import json
import sys
import tempfile
import tomllib
import unittest
from pathlib import Path
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPT_PATH = REPO_ROOT / "upload-slidecast"
CORS_JSON_PATH = REPO_ROOT / "docs" / "r2-cors.json"


def load_module():
    loader = importlib.machinery.SourceFileLoader("upload_slidecast", str(SCRIPT_PATH))
    spec = importlib.util.spec_from_loader("upload_slidecast", loader)
    assert spec is not None
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    loader.exec_module(mod)
    return mod


def make_raw_bundle(
    bdir: Path,
    *,
    bundle_id: str,
    lang: str,
    mode: str = "deck",
    slide_format: str = "svg",
    slide_ids: list[str] | None = None,
    svg_body: str | None = None,
    audio_bytes: bytes = b"AUDIO-BYTES",
) -> Path:
    bdir.mkdir(parents=True, exist_ok=True)
    slide_ids = slide_ids or ["title", "intro.md#1"]
    slides = []
    for idx, sid in enumerate(slide_ids, start=1):
        files = {}
        for th in ("light", "dark"):
            ext = "svg" if slide_format == "svg" else ("html" if slide_format == "html" else "webp")
            rel = f"slides/{th}/{idx:02d}.{ext}"
            fpath = bdir / rel
            fpath.parent.mkdir(parents=True, exist_ok=True)
            if slide_format == "svg":
                fpath.write_text(
                    svg_body
                    if svg_body is not None
                    else f'<svg viewBox="0 0 960 540"><text>{lang}-{th}-{sid}</text></svg>',
                    encoding="utf-8",
                )
            elif slide_format == "html":
                fpath.write_text(
                    svg_body
                    if svg_body is not None
                    else f'<section class="sc-slide sc-theme-{th}"><h2>{lang}-{th}-{sid}</h2></section>',
                    encoding="utf-8",
                )
            else:
                fpath.write_bytes(f"WEBP-{lang}-{th}-{sid}".encode("utf-8"))
            files[th] = rel
        slides.append(
            {
                "id": sid,
                "index": idx,
                "heading": f"Heading {sid}",
                "chapter_index": 0 if idx == 1 else 1,
                "notes": f"Notes {lang}",
                "files": files,
            }
        )
    mf: dict = {
        "schema_version": 1,
        "id": bundle_id,
        "lang": lang,
        "mode": mode,
        "engine": "typst" if slide_format == "svg" else "marp",
        "slide_format": slide_format,
        "aspect_ratio": "16:9",
        "width": 960,
        "height": 540,
        "themes": ["light", "dark"],
        "title": f"Title {lang}",
        "slides": slides,
        "chapters": [
            {"index": 1, "id": "intro.md", "title": "Intro", "slide_id": slide_ids[0], "start_ms": 0, "end_ms": 4000}
        ],
    }
    if mode == "deepdive":
        (bdir / "audio.m4a").write_bytes(audio_bytes)
        (bdir / "subtitles.vtt").write_text("WEBVTT\n\n00:00:00.000 --> 00:00:04.000\n<v Alex>Hi.\n", encoding="utf-8")
        mf["audio"] = {
            "file": "audio.m4a",
            "codec": "aac",
            "sample_rate": 48000,
            "channels": 1,
            "duration_ms": 4000,
        }
        mf["subtitles"] = {"file": "subtitles.vtt", "format": "webvtt", "lang": lang}
        mf["timeline"] = [
            {"start_ms": 0, "end_ms": 2000, "slide_id": slide_ids[0], "chapter_index": 1},
            {"start_ms": 2000, "end_ms": 4000, "slide_id": slide_ids[-1], "chapter_index": 1},
        ]
    (bdir / "slidecast.json").write_text(json.dumps(mf), encoding="utf-8")
    return bdir


class TestUploadSlidecast(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.mod = load_module()

    def test_r2_cors_json_template_is_valid(self):
        rules = json.loads(CORS_JSON_PATH.read_text(encoding="utf-8"))
        self.assertIsInstance(rules, list)
        self.assertGreaterEqual(len(rules), 1)
        rule = rules[0]
        self.assertIn("https://blog.oldienki.xyz", rule["AllowedOrigins"])
        self.assertIn("http://localhost:4321", rule["AllowedOrigins"])
        self.assertIn("GET", rule["AllowedMethods"])
        self.assertIn("Range", rule["AllowedHeaders"])

    # --- Happy Path ---

    def test_import_packed_svg_deepdive_uploads_audio_and_writes_catalog(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src_dir = root / "incoming"
            src_dir.mkdir()
            audio_bytes = b"M4A-RU-AUDIO"
            audio_sha = hashlib.sha256(audio_bytes).hexdigest()
            (src_dir / "uart.ru.m4a").write_bytes(audio_bytes)

            pack_payload = {
                "schema_version": 1,
                "pack_format": "slidecast-pack",
                "id": "uart",
                "default_lang": "ru",
                "slide_format": "svg",
                "aspect_ratio": "16:9",
                "width": 960,
                "height": 540,
                "themes": ["light", "dark"],
                "langs": {
                    "ru": {
                        "mode": "deepdive",
                        "title": "Шина UART",
                        "subtitle": "",
                        "speakers": [
                            {"name": "Alex", "role": "Host"},
                            {"name": "Maya", "role": "Architect"},
                            {"name": "Sam", "role": "Skeptic"},
                        ],
                        "audio": {
                            "file": "uart.ru.m4a",
                            "sha256": audio_sha,
                            "codec": "aac",
                            "sample_rate": 48000,
                            "channels": 1,
                            "duration_ms": 5000,
                        },
                        "subtitles_vtt": "WEBVTT\n\n00:00:00.000 --> 00:00:05.000\n<v Alex>Привет.\n",
                        "slides": [
                            {
                                "id": "title",
                                "index": 1,
                                "heading": "Шина UART",
                                "chapter_index": 0,
                                "notes": "Заметки",
                                "light": '<svg viewBox="0 0 960 540"><image href="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="/></svg>',
                                "dark": '<svg viewBox="0 0 960 540"><text>Dark</text></svg>',
                            }
                        ],
                        "chapters": [],
                        "timeline": [{"start_ms": 0, "end_ms": 5000, "slide_id": "title", "chapter_index": 1}],
                    },
                    "en": {
                        "mode": "deck",
                        "title": "UART Bus",
                        "subtitle": "",
                        "slides": [
                            {
                                "id": "title",
                                "index": 1,
                                "heading": "UART Bus",
                                "chapter_index": 0,
                                "notes": "",
                                "light": '<svg viewBox="0 0 960 540"><text>Light EN</text></svg>',
                                "dark": '<svg viewBox="0 0 960 540"><text>Dark EN</text></svg>',
                            }
                        ],
                        "chapters": [],
                    },
                },
            }
            pack_file = src_dir / "uart.slidecast.json"
            pack_file.write_text(json.dumps(pack_payload), encoding="utf-8")

            out_dir = root / "slidecast"
            uploaded = []

            def fake_upload(src, obj_key, **_kwargs):
                uploaded.append((src.name, obj_key))
                return True

            with mock.patch.object(self.mod, "upload_to_r2", side_effect=fake_upload):
                res = self.mod.import_slidecast([pack_file], slidecast_dir=out_dir)

            self.assertEqual(res.name, "uart")
            self.assertEqual(res.langs, ("ru", "en"))
            self.assertEqual(uploaded, [("uart.ru.m4a", f"{audio_sha}.m4a")])
            self.assertTrue((out_dir / "uart.toml").is_file())
            self.assertTrue((out_dir / "uart.json").is_file())

            toml_data = tomllib.loads((out_dir / "uart.toml").read_text(encoding="utf-8"))
            self.assertEqual(toml_data["default_lang"], "ru")
            self.assertEqual(toml_data["slide_format"], "svg")
            self.assertEqual(toml_data["langs"]["ru"]["audio"], f"{audio_sha}.m4a")
            self.assertEqual(toml_data["langs"]["en"]["mode"], "deck")

            json_data = json.loads((out_dir / "uart.json").read_text(encoding="utf-8"))
            self.assertEqual(json_data["langs"]["ru"]["audio"]["object"], f"{audio_sha}.m4a")
            self.assertNotIn("file", json_data["langs"]["ru"]["audio"])
            self.assertEqual(len(json_data["langs"]["ru"]["speakers"]), 3)
            self.assertEqual(json_data["langs"]["ru"]["speakers"][2]["role"], "Skeptic")

    def test_import_raw_agentic_webp_bundles_merges_and_deduplicates_r2(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            b_ru = make_raw_bundle(root / "b-ru", bundle_id="demo-ru", lang="ru", slide_format="webp")
            b_en = make_raw_bundle(root / "b-en", bundle_id="demo-en", lang="en", slide_format="webp")
            shared = b"SAME-WEBP"
            (b_ru / "slides/light/01.webp").write_bytes(shared)
            (b_en / "slides/light/01.webp").write_bytes(shared)

            seen_uploads = []

            def fake_upload(_src, obj_key, **_kwargs):
                seen_uploads.append(obj_key)
                return obj_key != f"{hashlib.sha256(shared).hexdigest()}.webp"

            with mock.patch.object(self.mod, "upload_to_r2", side_effect=fake_upload):
                res = self.mod.import_slidecast([b_ru, b_en], slidecast_dir=root / "slidecast")

            self.assertEqual(res.name, "demo")
            self.assertEqual(res.slide_format, "webp")
            # 7 unique objects (1 skipped as existing, 6 uploaded)
            self.assertEqual(len(seen_uploads), 7)
            self.assertEqual(len(res.skipped_objects), 1)
            self.assertEqual(len(res.uploaded_objects), 6)

    def test_import_html_slidecast_bundle_writes_catalog_and_json(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            b_ru = make_raw_bundle(root / "h-ru", bundle_id="web-ru", lang="ru", slide_format="html")
            b_en = make_raw_bundle(root / "h-en", bundle_id="web-en", lang="en", slide_format="html")
            out_dir = root / "slidecast"
            res = self.mod.import_slidecast([b_ru, b_en], slidecast_dir=out_dir, no_upload=True)
            self.assertEqual(res.name, "web")
            self.assertEqual(res.slide_format, "html")
            toml_data = tomllib.loads((out_dir / "web.toml").read_text(encoding="utf-8"))
            self.assertEqual(toml_data["slide_format"], "html")
            json_data = json.loads((out_dir / "web.json").read_text(encoding="utf-8"))
            self.assertIn("sc-slide", json_data["langs"]["ru"]["slides"][0]["light"])

    def test_update_deletes_stale_r2_audio_while_preserving_shared_sibling_objects(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            out_dir = root / "slidecast"
            old_ru = b"OLD-RU-AUDIO-V1"
            old_en = b"SHARED-EN-AUDIO-V1"
            new_ru = b"NEW-RU-AUDIO-V2"
            old_ru_key = f"{hashlib.sha256(old_ru).hexdigest()}.m4a"
            old_en_key = f"{hashlib.sha256(old_en).hexdigest()}.m4a"
            new_ru_key = f"{hashlib.sha256(new_ru).hexdigest()}.m4a"

            # Initial import with RU + EN audio
            b_ru_v1 = make_raw_bundle(
                root / "v1-ru", bundle_id="demo-ru", lang="ru", mode="deepdive", slide_format="html", audio_bytes=old_ru
            )
            b_en_v1 = make_raw_bundle(
                root / "v1-en", bundle_id="demo-en", lang="en", mode="deepdive", slide_format="html", audio_bytes=old_en
            )
            # Sibling slidecast shares old_en_key so it must NOT be deleted when demo drops EN audio
            b_other = make_raw_bundle(
                root / "other-en", bundle_id="other-en", lang="en", mode="deepdive", slide_format="html", audio_bytes=old_en
            )
            with mock.patch.object(self.mod, "upload_to_r2", return_value=True):
                self.mod.import_slidecast([b_ru_v1, b_en_v1], slidecast_dir=out_dir, name="demo")
                self.mod.import_slidecast([b_other], slidecast_dir=out_dir, name="other")

            # Re-import demo with updated RU audio and silent EN deck
            b_ru_v2 = make_raw_bundle(
                root / "v2-ru", bundle_id="demo-ru", lang="ru", mode="deepdive", slide_format="html", audio_bytes=new_ru
            )
            b_en_v2 = make_raw_bundle(
                root / "v2-en", bundle_id="demo-en", lang="en", mode="deck", slide_format="html"
            )
            deleted: list[str] = []

            def fake_delete(obj_key, **_kwargs):
                deleted.append(obj_key)
                return True

            with (
                mock.patch.object(self.mod, "upload_to_r2", return_value=True),
                mock.patch.object(self.mod, "delete_from_r2", side_effect=fake_delete),
            ):
                # With --keep-old nothing is deleted
                res_keep = self.mod.import_slidecast(
                    [b_ru_v2, b_en_v2], slidecast_dir=out_dir, name="demo", keep_old=True, dry_run=True
                )
                self.assertEqual(res_keep.deleted_objects, ())
                self.assertEqual(deleted, [])

                # Default update deletes old_ru_key ONLY (preserves old_en_key used by 'other')
                res_upd = self.mod.import_slidecast([b_ru_v2, b_en_v2], slidecast_dir=out_dir, name="demo")
                self.assertEqual(res_upd.uploaded_objects, (new_ru_key,))
                self.assertEqual(res_upd.deleted_objects, (old_ru_key,))
                self.assertEqual(deleted, [old_ru_key])
                self.assertNotIn(old_en_key, deleted)

    # --- Edge Cases ---

    def test_dry_run_writes_nothing_and_check_cors_parses_headers(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            b = make_raw_bundle(root / "solo", bundle_id="solo", lang="en", mode="deepdive")
            out_dir = root / "slidecast"
            rc = self.mod.main(["--dry-run", "--slidecast-dir", str(out_dir), str(b)])
            self.assertEqual(rc, 0)
            self.assertFalse(out_dir.exists())

        fake_resp = mock.MagicMock()
        fake_resp.status = 200
        fake_resp.headers = {
            "Access-Control-Allow-Origin": "https://blog.oldienki.xyz",
            "Access-Control-Allow-Methods": "GET, HEAD",
        }
        fake_resp.__enter__.return_value = fake_resp
        with mock.patch.object(self.mod.urllib.request, "urlopen", return_value=fake_resp):
            ok, msg = self.mod.check_r2_cors()
        self.assertTrue(ok)
        self.assertIn("CORS OK", msg)

    # --- Negative Cases ---

    def test_rejects_raster_svg_slide_id_mismatch_path_traversal_and_missing_cors(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            b_bad_svg = make_raw_bundle(
                root / "bad-svg",
                bundle_id="badsvg",
                lang="en",
                svg_body='<svg><image href="data:image/png;base64,AAA"/></svg>',
            )
            with self.assertRaisesRegex(ValueError, "embedded raster"):
                self.mod.import_slidecast([b_bad_svg], slidecast_dir=root / "sc", no_upload=True)

            b_bad_html = make_raw_bundle(
                root / "bad-html",
                bundle_id="badhtml",
                lang="en",
                slide_format="html",
                svg_body='<section class="sc-slide"><script>alert(1)</script></section>',
            )
            with self.assertRaisesRegex(ValueError, "forbidden <script>"):
                self.mod.import_slidecast([b_bad_html], slidecast_dir=root / "sc", no_upload=True)

            b_bad_spk = make_raw_bundle(root / "bad-spk", bundle_id="badspk", lang="en", mode="deepdive")
            mf_path = b_bad_spk / "slidecast.json"
            mf_data = json.loads(mf_path.read_text(encoding="utf-8"))
            mf_data["speakers"] = [{"name": "", "role": "Host"}]
            mf_path.write_text(json.dumps(mf_data), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "speakers\\[0\\]\\.name"):
                self.mod.import_slidecast([b_bad_spk], slidecast_dir=root / "sc", no_upload=True)

            b1 = make_raw_bundle(root / "m1", bundle_id="m-ru", lang="ru", slide_ids=["title", "a#1"])
            b2 = make_raw_bundle(root / "m2", bundle_id="m-en", lang="en", slide_ids=["title", "b#1"])
            with self.assertRaisesRegex(ValueError, "parity mismatch"):
                self.mod.import_slidecast([b1, b2], slidecast_dir=root / "sc", no_upload=True)

            with self.assertRaisesRegex(ValueError, "Invalid slidecast name"):
                self.mod.import_slidecast([b1], slidecast_dir=root / "sc", name="../evil", no_upload=True)

        fake_bad = mock.MagicMock()
        fake_bad.status = 200
        fake_bad.headers = {}
        fake_bad.__enter__.return_value = fake_bad
        with mock.patch.object(self.mod.urllib.request, "urlopen", return_value=fake_bad):
            ok, msg = self.mod.check_r2_cors()
        self.assertFalse(ok)
        self.assertIn("CORS preflight failed", msg)


if __name__ == "__main__":
    unittest.main()
