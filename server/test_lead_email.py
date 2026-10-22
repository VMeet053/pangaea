import ast
import base64
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
import os

from bson import ObjectId
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).parent))
from utils.lead_email import prepare_email, registered_email
from utils.email_utils import send_reminder_email


class LeadEmailTests(unittest.TestCase):
    def test_brevo_sends_when_resend_is_not_configured(self):
        with patch.dict(os.environ, {"BREVO_API_KEY": "test", "SMTP_FROM_EMAIL": "sender@example.com"}, clear=True), patch("utils.email_utils.requests.post") as post:
            post.return_value.status_code = 201
            sent, _ = send_reminder_email("client@example.com", "Details", "<p>Details</p>", "Details", [{"filename": "a.pdf", "content": "JVBERg=="}])
            self.assertTrue(sent)
            self.assertEqual(post.call_args.args[0], "https://api.brevo.com/v3/smtp/email")
            payload = post.call_args.kwargs["json"]
            self.assertEqual(payload["to"], [{"email": "client@example.com"}])
            self.assertEqual(payload["attachment"], [{"name": "a.pdf", "content": "JVBERg=="}])

    def test_missing_configuration_never_calls_provider(self):
        for env in ({}, {"BREVO_API_KEY": "test"}):
            with patch.dict(os.environ, env, clear=True), patch("utils.email_utils.requests.post") as post:
                sent, _ = send_reminder_email("client@example.com", "Details", "html", "text")
                self.assertFalse(sent)
                post.assert_not_called()

    def test_ambiguous_delivery_is_not_retried_with_another_provider(self):
        import requests
        for env in (
            {"RESEND_API_KEY": "test", "BREVO_API_KEY": "test"},
            {"BREVO_API_KEY": "test", "SMTP_FROM_EMAIL": "sender@example.com"},
        ):
            with patch.dict(os.environ, env, clear=True), patch("utils.email_utils.requests.post") as post:
                post.side_effect = requests.Timeout('Timed out')
                sent, _ = send_reminder_email("client@example.com", "Details", "html", "text")
                self.assertFalse(sent)
                post.assert_called_once()

    def test_brevo_rejection_is_reported_and_never_retried(self):
        with patch.dict(os.environ, {"BREVO_API_KEY": "test", "SMTP_FROM_EMAIL": "sender@example.com"}, clear=True), patch("utils.email_utils.requests.post") as post:
            post.return_value.status_code = 400
            post.return_value.json.return_value = {"message": "Sender not verified"}
            sent, message = send_reminder_email("client@example.com", "Details", "html", "text")
            self.assertFalse(sent)
            self.assertEqual(message, "Sender not verified")
            post.assert_called_once()

    def test_email_provider_receives_attachments_and_registered_recipient(self):
        attachments = [{"filename": "a.pdf", "content": "JVBERg=="}]
        with patch.dict(os.environ, {"RESEND_API_KEY": "test", "REMINDER_FROM_EMAIL": "sender@example.com"}), \
                patch("utils.email_utils.requests.post") as post:
            post.return_value.status_code = 201
            sent, _ = send_reminder_email("client@example.com", "Details", "<p>Details</p>", "Details", attachments)
            self.assertTrue(sent)
            self.assertEqual(post.call_args.kwargs["json"]["attachments"], attachments)
            self.assertEqual(post.call_args.kwargs["json"]["to"], ["client@example.com"])

    def test_recipient_comes_from_registered_preferred_address(self):
        self.assertEqual(registered_email({"email": "old@example.com", "emailAddresses": [
            {"emailAddress": "preferred@example.com", "isPreferred": True}]}), "preferred@example.com")
        with self.assertRaises(HTTPException):
            registered_email({"email": "invalid"})

    def test_details_and_binary_attachments_are_complete_and_html_escaped(self):
        lead = {"fullName": "<Client>", "email": "client@example.com", "passportNumber": "ABC123",
                "secondaryApplicants": [{"secondaryFirstName": "Child"}],
                "notes": "internal note", "ownerId": "private-id"}
        docs = [{"originalFileName": "a.pdf"}, {"originalFileName": "a.png"}, {"originalFileName": "a.png"}]
        reader = Mock(side_effect=[b"%PDF-test", b"\x89PNG\x00", b"another image"])
        recipient, html, text, attachments = prepare_email(lead, docs, reader)
        self.assertEqual(recipient, "client@example.com")
        self.assertIn("ABC123", text)
        self.assertIn("Child", text)
        self.assertIn("&lt;Client&gt;", html)
        self.assertNotIn("internal note", text)
        self.assertNotIn("private-id", text)
        self.assertEqual(len(attachments), 3)
        self.assertEqual(base64.b64decode(attachments[1]["content"]), b"\x89PNG\x00")
        self.assertEqual(attachments[2]["filename"], "a-2.png")

    def test_missing_or_oversize_documents_prevent_preparation(self):
        for reader, status in ((Mock(side_effect=FileNotFoundError()), 409),
                               (Mock(return_value=b"x" * (25 * 1024 * 1024 + 1)), 413)):
            with self.assertRaises(HTTPException) as caught:
                prepare_email({"email": "client@example.com"}, [{"originalFileName": "a.pdf"}], reader)
            self.assertEqual(caught.exception.status_code, status)

    def load_route(self, lead):
        source = Path(__file__).parent / "routes" / "leads.py"
        node = next(n for n in ast.parse(source.read_text(encoding="utf-8")).body
                    if isinstance(n, ast.FunctionDef) and n.name == "send_lead_email")
        node.decorator_list = []
        node.body = [n for n in node.body if not isinstance(n, ast.ImportFrom)]
        self.db = Mock()
        self.db.leads.find_one.return_value = lead
        self.db.documents.find.return_value.sort.return_value = [{"originalFileName": "a.pdf"}]
        self.send = Mock(return_value=(True, "accepted"))
        scope = {"ownerId": "allowed-owner"}
        namespace = {"db": self.db, "ObjectId": ObjectId, "HTTPException": HTTPException,
                     "Depends": lambda x: None, "get_current_user": Mock(),
                     "get_lead_scope_query": lambda user: scope, "prepare_email": prepare_email,
                     "agreement_bytes": lambda doc: b"%PDF", "send_reminder_email": self.send}
        exec(compile(ast.Module(body=[node], type_ignores=[]), str(source), "exec"), namespace)
        return namespace["send_lead_email"]

    def test_route_scopes_access_and_sends_actual_attachments(self):
        oid = ObjectId()
        route = self.load_route({"_id": oid, "email": "client@example.com"})
        result = route(str(oid), {})
        self.assertEqual(self.db.leads.find_one.call_args.args[0], {"_id": oid, "ownerId": "allowed-owner"})
        self.assertEqual(result["attachmentCount"], 1)
        self.assertEqual(self.send.call_args.args[0], "client@example.com")
        self.assertEqual(base64.b64decode(self.send.call_args.kwargs["attachments"][0]["content"]), b"%PDF")
        self.send.return_value = (False, "Provider refused")
        with self.assertRaises(HTTPException) as caught:
            route(str(oid), {})
        self.assertEqual(caught.exception.status_code, 502)

    def test_unauthorized_lead_never_sends(self):
        route = self.load_route(None)
        with self.assertRaises(HTTPException) as caught:
            route(str(ObjectId()), {})
        self.assertEqual(caught.exception.status_code, 404)
        self.send.assert_not_called()


if __name__ == "__main__":
    unittest.main()
