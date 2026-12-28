"""Check the two-host deployment without SSH, a running daemon or a registry."""
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import unittest

ROOT = Path(__file__).resolve().parents[2]


def docker_json(*args, tag=""):
    config = dict(os.environ, PI_LAN_IP="127.0.0.1",
                  CUPS_ADMIN_PASSWORD="test-only", BETTER_AUTH_URL="http://localhost:3000",
                  PRINTHUB_IMAGE_TAG=tag)
    return json.loads(subprocess.check_output(
        ["docker", *args], cwd=ROOT, env=config, text=True,
    ))


def compose(name, tag=""):
    return docker_json("compose", "--env-file", "/dev/null", "-f",
                       f"docker-compose.{name}.yaml", "config", "--format", "json", tag=tag)


class BuildArchive(unittest.TestCase):
    def test_remote_archive_includes_dashboard_scripts_only(self):
        # scripts/build-pi sends the committed tree, not the working directory.
        archive = subprocess.check_output(
            ["git", "archive", "--format=tar", "HEAD", "dashboard", "scripts"],
            cwd=ROOT,
        )
        with tarfile.open(fileobj=io.BytesIO(archive)) as files:
            self.assertIn("dashboard/scripts/pdf-assets.mjs", files.getnames())
            self.assertNotIn("scripts/build-pi", files.getnames())


@unittest.skipUnless(shutil.which("docker"), "Requires Docker Compose and Buildx")
class RemoteBuild(unittest.TestCase):
    def test_coolify_usb_paths_are_literal_before_interpolation(self):
        for name in ("coolify", "pi"):
            with self.subTest(name=name):
                raw = docker_json("compose", "--env-file", "/dev/null", "-f",
                                  f"docker-compose.{name}.yaml", "config",
                                  "--no-interpolate", "--format", "json")
                volumes = raw["services"]["cups"]["volumes"]
                usb, = [v for v in volumes if isinstance(v, dict) and v["type"] == "bind"]
                self.assertRegex(usb["source"], r"^/dev/bus/usb/[0-9]{3}$")
                self.assertEqual(usb["target"], usb["source"])
                self.assertTrue(usb["read_only"])

    def test_private_converter_has_no_access_to_accounts_or_cups(self):
        services = compose("pi")["services"]
        converter = services["converter"]
        self.assertEqual(converter["network_mode"], "none")
        self.assertTrue(converter["read_only"])
        self.assertFalse(converter.get("ports"))
        self.assertFalse(converter.get("environment"))
        socket, = converter["volumes"]
        self.assertEqual(socket["source"], "convert-runtime")
        self.assertTrue(any(v["source"] == socket["source"] and v["read_only"]
                            for v in services["printhub"]["volumes"]))

    def test_same_runtime_without_local_builds(self):
        original = compose("coolify")
        pi = compose("pi")
        self.assertEqual(pi["volumes"], original["volumes"])
        self.assertEqual(pi["services"].keys(), original["services"].keys())
        for name, service in pi["services"].items():
            self.assertEqual(service.pop("image"), f"localhost/printhub/{name}:pi")
            self.assertEqual(service.pop("platform"), "linux/arm64")
            self.assertEqual(service.pop("pull_policy"), "never")
            original["services"][name].pop("build")
            self.assertEqual(service, original["services"][name])

    def test_builder_exports_matching_arm64_images(self):
        revision = "a" * 40
        build = docker_json("buildx", "bake", "-f", "docker-compose.build.yaml",
                            "--print", tag=revision)
        runtime = compose("pi", revision)["services"]
        self.assertEqual(set(build["group"]["default"]["targets"]), set(runtime))
        for name, service in runtime.items():
            target = build["target"][name]
            self.assertEqual(target["platforms"], ["linux/arm64"])
            self.assertEqual(target["tags"], [service["image"]])
            self.assertEqual(target["labels"]["org.opencontainers.image.revision"], revision)
            self.assertTrue((ROOT / target["context"] / target["dockerfile"]).is_file())
