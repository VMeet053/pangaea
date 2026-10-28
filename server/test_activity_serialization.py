"""Regression coverage for transfer activities returned on lead profiles."""
import ast
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock

from bson import ObjectId
from fastapi.encoders import jsonable_encoder


class ActivitySerializationTests(unittest.TestCase):
    def setUp(self):
        source = Path(__file__).parent / "routes" / "activities.py"
        tree = ast.parse(source.read_text(encoding="utf-8"))
        function = next(node for node in tree.body
                        if isinstance(node, ast.FunctionDef) and node.name == "get_activities")
        function.decorator_list = []
        self.activities = Mock()
        namespace = {
            "ObjectId": ObjectId, "jsonable_encoder": jsonable_encoder,
            "db": SimpleNamespace(activities=self.activities),
            "Depends": lambda value: None, "get_current_user": lambda: None,
        }
        exec(compile(ast.Module(body=[function], type_ignores=[]), str(source), "exec"), namespace)
        self.get_activities = namespace["get_activities"]
        self.lead_id = ObjectId()

    def encode_response(self, records):
        self.activities.aggregate.return_value = deepcopy(records)
        response = self.get_activities(str(self.lead_id), {})
        # FastAPI applies its standard encoder without a custom BSON encoder.
        return jsonable_encoder(response)

    def test_transfer_audit_ids_are_json_safe(self):
        audit = {
            "_id": ObjectId(), "leadId": self.lead_id, "action": "LEAD_TRANSFER",
            "performedBy": ObjectId(), "sourceUserId": ObjectId(),
            "destinationUserId": ObjectId(), "destinationBranchId": ObjectId(),
            "transferReason": "Quick transfer from leads list", "count": 1,
            "timestamp": datetime(2026, 10, 5, tzinfo=timezone.utc),
        }
        result = self.encode_response([audit])[0]
        for field, value in audit.items():
            if isinstance(value, ObjectId):
                self.assertEqual(result[field], str(value))
        self.assertEqual(result["count"], 1)
        self.assertEqual(result["action"], "LEAD_TRANSFER")
        self.assertIsNone(result["userId"])

    def test_normal_activity_keeps_user_name_and_hides_user_document(self):
        result = self.encode_response([{
            "_id": ObjectId(), "leadId": self.lead_id, "userId": ObjectId(),
            "type": "CALL", "body": "Follow up", "user": {
                "_id": ObjectId(), "name": "Test User", "passwordHash": "private",
            },
        }])[0]
        self.assertEqual(result["userName"], "Test User")
        self.assertNotIn("user", result)
        self.assertEqual(result["body"], "Follow up")

    def test_nested_metadata_and_mixed_activity_history(self):
        reference = ObjectId()
        result = self.encode_response([
            {"_id": ObjectId(), "leadId": self.lead_id, "type": "CALL"},
            {"_id": ObjectId(), "leadId": self.lead_id, "action": "LEAD_TRANSFER",
             "metadata": {"previousOwners": [reference], "source": None}},
        ])
        self.assertEqual(len(result), 2)
        self.assertEqual(result[1]["metadata"]["previousOwners"], [str(reference)])
        self.assertIsNone(result[1]["metadata"]["source"])


if __name__ == "__main__":
    unittest.main()
