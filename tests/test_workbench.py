import json
import sys
import tempfile
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch


sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import workbench


class WorkbenchTest(unittest.TestCase):
    def test_legacy_language_preference_is_removed_without_resetting_settings(self):
        value = {**workbench.DEFAULT, "theme": "coal", "picker": "keys", "partitions": True}
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "workbench.json"
            path.write_text(json.dumps({**value, "language": "tr"}), encoding="utf-8")
            self.assertEqual(workbench.load_preferences(path), value)
            self.assertEqual(json.loads(path.read_text(encoding="utf-8")), value)

    def test_persists_three_levels_and_rejects_invalid_or_stale_updates(self):
        first, second, third, fourth = [str(uuid.uuid4()) for _ in range(4)]
        folders = [{"id": first, "name": "Team", "parent": None},
                   {"id": second, "name": "Service", "parent": first},
                   {"id": third, "name": "Migration", "parent": second}]
        defaults = workbench.DEFAULT
        value = {**defaults, "partitions": True, "folders": folders, "theme": "coal",
                 "projects": {"project-1": {"folder": third, "name": "My project"}}}
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "workbench.json"
            self.assertEqual(workbench.load_preferences(path), defaults)
            self.assertEqual(workbench.update_preferences(path, defaults, {"base": defaults, "value": value}), value)
            self.assertEqual(workbench.load_preferences(path), value)
            self.assertEqual(workbench.update_preferences(path, value, {"base": defaults, "value": defaults}), value)
        self.assertFalse(workbench.valid_preferences({**value, "folders": [*folders, {
            "id": fourth, "name": "Too deep", "parent": third,
        }]}))
        self.assertFalse(workbench.valid_preferences({**value, "projects": {"project-1": {"folder": fourth, "name": "My project"}}}))
        self.assertTrue(workbench.valid_preferences({**defaults, "theme": "obsidian"}))

    def test_turn_diff_looks_up_an_existing_turn_file_by_index(self):
        endpoint = (11, 22, "local-token")
        uri = "file:///tmp/one%20file.txt"
        summary = {"fileDiffs": {uri: {"additions": 1, "deletions": 1}, "file:///tmp/artifact.md": {"isArtifactFile": True}}}
        response = {"fileDiffs": {uri: {"originalContents": "before\n", "modifiedContents": "after\n"}}}
        with patch.object(workbench, "rpc", side_effect=[summary, response]) as call:
            preview = workbench.turn_preview(endpoint, "example-conversation", 3, 0)
            self.assertEqual(preview, {"files": [{"name": "one file.txt", "additions": 1, "deletions": 1}],
                                       "lines": ["@@ -1 +1 @@", "-before", "+after"], "limited": False})
            call.assert_called_with(endpoint, "GetTurnDiff", {"conversationId": "example-conversation", "stepIndex": 3,
                                                              "fileUris": [uri]})
        with patch.object(workbench, "rpc", return_value=summary) as call:
            workbench.turn_preview(endpoint, "example-conversation", 3, 10)
            self.assertEqual(call.call_count, 1)
