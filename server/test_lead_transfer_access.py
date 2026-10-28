"""Run with a disposable MongoDB: TEST_MONGO_URL=mongodb://127.0.0.1:27028.

Load route helpers without importing app startup or production database settings.
"""
import ast
import os
from pathlib import Path
import unittest
from uuid import uuid4

from bson import ObjectId
from fastapi import HTTPException
from pymongo import MongoClient
from utils.lead_transfer import transfer_update


def load_functions(path, names, namespace):
    tree = ast.parse(path.read_text(encoding="utf-8"))
    nodes = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in names]
    for node in nodes:
        node.decorator_list = []
    exec(compile(ast.Module(body=nodes, type_ignores=[]), str(path), "exec"), namespace)


@unittest.skipUnless(os.environ.get("TEST_MONGO_URL"), "Set TEST_MONGO_URL to a disposable MongoDB")
class TransferAccessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = MongoClient(os.environ["TEST_MONGO_URL"], serverSelectionTimeoutMS=3000)
        cls.db = cls.client["test_transfer_" + uuid4().hex]
        root = Path(__file__).parent
        cls.ns = {"db": cls.db, "ObjectId": ObjectId, "HTTPException": HTTPException,
                  "Depends": lambda value: None, "get_current_user": lambda: None}
        load_functions(root / "middleware/auth.py", {"get_personal_lead_query", "get_lead_scope_query"}, cls.ns)
        load_functions(root / "routes/leads.py", {"_serialize_lead", "get_leads", "get_lead", "get_lead_notes"}, cls.ns)
        load_functions(root / "routes/documents.py", {"_check_lead_access"}, cls.ns)

    @classmethod
    def tearDownClass(cls):
        cls.client.drop_database(cls.db.name)
        cls.client.close()

    def setUp(self):
        for collection in self.db.list_collection_names():
            self.db[collection].delete_many({})
        self.source = {"_id": ObjectId(), "role": "ADMIN", "branchId": ObjectId()}
        self.target = {"_id": ObjectId(), "role": "ADMIN", "branchId": ObjectId()}
        self.other = {"_id": ObjectId(), "role": "ADMIN", "branchId": ObjectId()}
        self.lead_id = self.db.leads.insert_one({
            "ownerId": self.source["_id"], "branchId": self.source["branchId"],
            "fullName": "Transfer regression", "createdAt": 1,
        }).inserted_id

    def transfer(self, target):
        self.db.leads.update_one({"_id": self.lead_id}, transfer_update(
            target["_id"], target["branchId"], self.source["_id"]))

    def assert_visible(self, user):
        for scope in ("my", "all"):
            leads = self.ns["get_leads"](scope, user)
            self.assertIn(str(self.lead_id), [lead["_id"] for lead in leads])
        self.assertEqual(self.ns["get_lead"](str(self.lead_id), user)["_id"], str(self.lead_id))
        self.ns["_check_lead_access"](str(self.lead_id), user)
        self.assertEqual(self.ns["get_lead_notes"](str(self.lead_id), user), [])

    def test_sender_and_receiver_keep_full_profile_access(self):
        self.transfer(self.target)
        self.assert_visible(self.source)
        self.assert_visible(self.target)
        self.assertEqual(self.db.leads.count_documents({}), 1)
        self.assertEqual(self.ns["get_leads"]("all", self.other), [])
        with self.assertRaises(HTTPException):
            self.ns["get_lead"](str(self.lead_id), self.other)
        with self.assertRaises(HTTPException):
            self.ns["_check_lead_access"](str(self.lead_id), self.other)

    def test_repeated_transfer_retains_all_owners_without_duplicates(self):
        self.transfer(self.target)
        self.transfer(self.other)
        self.transfer(self.other)
        for user in (self.source, self.target, self.other):
            self.assert_visible(user)
        record = self.db.leads.find_one({"_id": self.lead_id})
        self.assertEqual(len(record["sharedUserIds"]), len(set(record["sharedUserIds"])))

    def test_bulk_transfer_preserves_each_original_branch(self):
        extra_branch = ObjectId()
        self.db.leads.insert_one({"ownerId": self.source["_id"], "branchId": extra_branch})
        self.db.leads.update_many({}, transfer_update(self.target["_id"], self.target["branchId"], self.source["_id"]))
        self.assertEqual(self.db.leads.count_documents({"sharedUserIds": self.source["_id"]}), 2)
        self.assertEqual(self.db.leads.count_documents({"sharedBranchIds": extra_branch}), 1)

    def test_old_quick_transfer_audit_restores_sender_access(self):
        self.db.leads.update_one({"_id": self.lead_id}, {"$set": {
            "ownerId": self.target["_id"], "branchId": self.target["branchId"]}})
        self.db.activities.insert_one({"action": "LEAD_TRANSFER", "leadId": self.lead_id,
                                       "sourceUserId": self.source["_id"]})
        self.assert_visible(self.source)

    def test_previous_branch_staff_keep_all_leads_access(self):
        self.transfer(self.target)
        colleague = {**self.source, "_id": ObjectId()}
        self.assertEqual(len(self.ns["get_leads"]("all", colleague)), 1)
        self.assertEqual(self.ns["get_leads"]("my", colleague), [])


if __name__ == "__main__":
    unittest.main()
