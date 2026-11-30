"""Offline checks for the collection boundary and bounded embedding request."""
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location(
    "qdrant_client", Path(__file__).resolve().parents[1] / "skills/qdrant/qdrant_client.py"
)
client = importlib.util.module_from_spec(spec)
spec.loader.exec_module(client)


class QdrantClientTests(unittest.TestCase):
    def test_requested_collection_and_timeout(self):
        for collection, expected in [("dev_interpretations", "dev_interpretations"),
                                     ("astrology_remedies", "astrology_remedies"),
                                     ("", "astrology_knowledge")]:
            with self.subTest(collection=collection):
                env = {"QDRANT_URL": "https://qdrant.invalid", "QDRANT_API_KEY": "test",
                       "OPENAI_API_KEY": "test", "QDRANT_COLLECTION": collection}
                responses = [Mock(status_code=200), Mock(status_code=200)]
                responses[0].json.return_value = {"data": [{"embedding": [0.1, 0.2]}]}
                responses[1].json.return_value = {"result": [{"payload": {"text": "reference"}}]}
                output = io.StringIO()
                with patch.dict(os.environ, env, clear=True), patch.object(
                    client.requests, "post", side_effect=responses
                ) as post, contextlib.redirect_stdout(output):
                    client.search_qdrant("traditional interpretation", 3)
                self.assertEqual(post.call_args_list[0].kwargs["timeout"], 10)
                self.assertEqual(post.call_args_list[1].args[0],
                                 f"https://qdrant.invalid/collections/{expected}/points/search")
                self.assertEqual(post.call_args_list[1].kwargs["timeout"], 10)
                self.assertEqual(json.loads(output.getvalue()), [{"text": "reference"}])

    def test_embedding_failure_does_not_search(self):
        with patch.dict(os.environ, {"QDRANT_URL": "https://qdrant.invalid",
                                    "QDRANT_API_KEY": "test", "OPENAI_API_KEY": "test"}, clear=True), \
             patch.object(client.requests, "post", side_effect=TimeoutError()) as post, \
             contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            client.search_qdrant("reference")
        self.assertEqual(post.call_count, 1)


if __name__ == "__main__":
    unittest.main()
