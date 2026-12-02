"""Regression tests for BSON values added after lead serialization."""
import ast
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock

from bson import ObjectId
from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder


class LeadResponseSerializationTests(unittest.TestCase):
    def setUp(self):
        source = Path(__file__).parent / "routes" / "leads.py"
        tree = ast.parse(source.read_text(encoding="utf-8"))
        names = {"_json_safe", "_serialize_lead", "get_lead"}
        functions = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in names]
        for function in functions:
            function.decorator_list = []

        self.lead_id = ObjectId()
        self.assessment_body_id = ObjectId()
        self.service_body_id = ObjectId()
        self.lead = {
            "_id": self.lead_id,
            "fullName": "Legacy BSON Lead",
            "assessmentBody": self.assessment_body_id,
            "services": [{"serviceType": "Skills assessment", "assessmentBody": self.service_body_id}],
        }
        self.leads = Mock()
        self.leads.find_one.side_effect = [deepcopy(self.lead), {"_id": self.lead_id}]
        self.users = Mock()
        self.branches = Mock()
        self.branches.find_one.return_value = None
        namespace = {
            "ObjectId": ObjectId,
            "HTTPException": HTTPException,
            "Depends": lambda value: None,
            "get_current_user": lambda: None,
            "get_lead_scope_query": lambda user: {},
            "db": SimpleNamespace(leads=self.leads, users=self.users, branches=self.branches),
            "datetime": datetime,
            "timezone": timezone,
        }
        exec(compile(ast.Module(body=functions, type_ignores=[]), str(source), "exec"), namespace)
        self.get_lead = namespace["get_lead"]

    def test_related_lead_service_fields_are_json_safe(self):
        response = self.get_lead(str(self.lead_id), {})

        # This is the encoding FastAPI applies to returned route data.
        encoded = jsonable_encoder(response)
        related = encoded["relatedLeads"][0]
        self.assertEqual(related["assessmentBody"], str(self.assessment_body_id))
        self.assertEqual(related["services"][0]["assessmentBody"], str(self.service_body_id))


if __name__ == "__main__":
    unittest.main()
