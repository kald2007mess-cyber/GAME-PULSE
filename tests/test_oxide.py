import unittest

from app.services.oxide import build_oxide_post


class OxidePostBuilderTests(unittest.TestCase):
    def test_builds_version_and_notes(self):
        post = build_oxide_post(
            version="1.25.12131b",
            notes=["New vehicle tab", "QR login"],
            extra_text="Community message",
        )
        self.assertIn("VERSION | 1.25.12131b", post)
        self.assertIn("» New vehicle tab", post)
        self.assertIn("» QR login", post)
        self.assertIn("Community message", post)
        self.assertTrue(post.endswith("ANDROID\n━━━━━━━━━━━━━━━"))

    def test_empty_notes_get_placeholder(self):
        post = build_oxide_post(version="Pending", notes=[])
        self.assertIn("Update notes will be added", post)


if __name__ == "__main__":
    unittest.main()
