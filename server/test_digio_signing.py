"""Signing request regression tests without provider or database access."""
import ast
import base64
import io
import os
from datetime import datetime, timezone
from pathlib import Path
import re
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from fastapi import HTTPException
import requests
from pypdf import PdfWriter
from utils.agreements import signature_coordinates


class DigioAccessTests(unittest.TestCase):
    def setUp(self):
        source = Path(__file__).parent / "routes" / "digio.py"
        tree = ast.parse(source.read_text(encoding="utf-8"))
        functions = [node for node in tree.body if isinstance(node, ast.FunctionDef)
                     and node.name in ("_config", "_digio_request")]
        self.http = Mock()
        self.http.RequestException = requests.RequestException
        self.namespace = {"os": os, "re": re, "requests": self.http, "HTTPException": HTTPException}
        exec(compile(ast.Module(body=functions, type_ignores=[]), str(source), "exec"), self.namespace)
        self.env = patch.dict(os.environ, {
            "DIGIO_ENV": " Sandbox ", "DIGIO_CLIENT_ID": " test-id ",
            "DIGIO_CLIENT_SECRET": " test-secret ",
        })
        self.env.start()
        self.addCleanup(self.env.stop)

    def test_config_normalizes_environment_and_credentials(self):
        self.assertEqual(self.namespace["_config"](),
                         ("https://ext.digio.in:444", ("test-id", "test-secret"), "sandbox"))

    def test_access_errors_identify_environment_without_exposing_response(self):
        for status in (401, 403):
            self.http.request.return_value = Mock(ok=False, status_code=status, text="private provider details")
            with self.subTest(status=status), self.assertRaises(HTTPException) as caught:
                self.namespace["_digio_request"]("POST", "/v2/client/document/uploadpdf", json={})
            self.assertEqual(caught.exception.status_code, 502)
            self.assertIn("Digio sandbox denied API access", caught.exception.detail)
            self.assertIn(str(status), caught.exception.detail)
            self.assertNotIn("private provider details", caught.exception.detail)
            self.assertNotIn("test-secret", caught.exception.detail)

    def test_whitespace_only_credentials_are_rejected_before_request(self):
        with patch.dict(os.environ, {"DIGIO_CLIENT_SECRET": "  "}):
            with self.assertRaises(HTTPException) as caught:
                self.namespace["_digio_request"]("GET", "/document")
        self.assertEqual(caught.exception.status_code, 503)
        self.http.request.assert_not_called()

    def test_provider_code_and_reference_are_preserved_without_private_message(self):
        response = Mock(ok=False, status_code=403)
        response.json.return_value = {
            "code": "ACCESS_DENIED", "details": "EX2610081106374384V6",
            "message": "private account details and test-secret",
        }
        self.http.request.return_value = response
        with self.assertRaises(HTTPException) as caught:
            self.namespace["_digio_request"]("POST", "/document", json={})
        self.assertIn("ACCESS_DENIED", caught.exception.detail)
        self.assertIn("EX2610081106374384V6", caught.exception.detail)
        self.assertNotIn("private account", caught.exception.detail)
        self.assertNotIn("test-secret", caught.exception.detail)

    def test_invalid_credentials_explains_matching_keys_and_redeployment(self):
        response = Mock(ok=False, status_code=403)
        response.json.return_value = {
            "code": "INVALID_API_CREDENTIALS", "details": "EX261008134449536U2I",
            "message": "private test-secret",
        }
        self.http.request.return_value = response
        with self.assertRaises(HTTPException) as caught:
            self.namespace["_digio_request"]("POST", "/document", json={})
        self.assertIn("Digio sandbox rejected", caught.exception.detail)
        self.assertIn("same Digio API key pair", caught.exception.detail)
        self.assertIn("redeploy", caught.exception.detail)
        self.assertNotIn("test-secret", caught.exception.detail)
        self.http.request.assert_called_once()

    def test_unstructured_or_private_provider_errors_are_not_exposed(self):
        for body in ({"code": "user@example.com", "details": "private account"},
                     {"code": {"secret": "private"}, "details": ["private"]}, []):
            response = Mock(ok=False, status_code=403)
            response.json.return_value = body
            self.http.request.return_value = response
            with self.subTest(body=body), self.assertRaises(HTTPException) as caught:
                self.namespace["_digio_request"]("POST", "/document", json={})
            self.assertNotIn("Provider code:", caught.exception.detail)
            self.assertNotIn("Support reference:", caught.exception.detail)
        response.json.side_effect = ValueError("HTML response")
        with self.assertRaises(HTTPException) as caught:
            self.namespace["_digio_request"]("POST", "/document", json={})
        self.assertEqual(caught.exception.status_code, 502)

    def test_entitlement_error_points_to_account_access_and_keeps_reference(self):
        response = Mock(ok=False, status_code=403)
        response.json.return_value = {
            "code": "NOT_SUFFICIENT_ENTITLEMENTS", "details": "EX261008111131992T41",
            "message": "private provider account details",
        }
        self.http.request.return_value = response
        with self.assertRaises(HTTPException) as caught:
            self.namespace["_digio_request"]("POST", "/v2/client/document/uploadpdf", json={})
        self.assertEqual(caught.exception.status_code, 502)
        self.assertIn("insufficient account entitlements", caught.exception.detail)
        self.assertIn("EX261008111131992T41", caught.exception.detail)
        self.assertNotIn("DIGIO_CLIENT_SECRET", caught.exception.detail)
        self.assertNotIn("private provider", caught.exception.detail)
        self.http.request.assert_called_once()


class SigningTests(unittest.TestCase):
    def setUp(self):
        source = Path(__file__).parent / "routes" / "digio.py"
        tree = ast.parse(source.read_text(encoding="utf-8"))
        functions = [node for node in tree.body if isinstance(node, ast.FunctionDef)
                     and node.name in ("_client_address_country", "_is_india_country", "_signing_contact", "start_signing")]
        function = next(node for node in functions if node.name == "start_signing")
        function.decorator_list = []
        self.doc = {"_id": "doc", "originalFileName": "agreement.pdf"}
        self.provider = Mock()
        self.provider.return_value.json.return_value = {"id": "DID123", "access_token": {"id": "token"}}
        self.documents = Mock()
        self.lead = {"fullName": "Customer", "phone": "+91 9876543210", "email": "client@example.com", "country": "India"}
        namespace = {
            "base64": base64, "re": re, "datetime": datetime, "timezone": timezone,
            "HTTPException": HTTPException, "Depends": lambda value: None,
            "get_current_user": Mock(), "_config": lambda: (None, None, "sandbox"),
            "_lead": lambda *args: self.lead,
            "_document": self.document,
            "_client_address_country": None,
            "_is_india_country": None,
            "signature_coordinates": signature_coordinates,
            "_digio_request": self.provider, "db": SimpleNamespace(documents=self.documents),
        }
        helper_nodes = [node for node in functions if node.name in ("_client_address_country", "_is_india_country", "_signing_contact")]
        exec(compile(ast.Module(body=helper_nodes + [function], type_ignores=[]), str(source), "exec"), namespace)
        self.start = namespace["start_signing"]
        self.user = {"_id": "sender-id", "email": "sender@example.com", "name": "Sender", "signingCountry": "India"}

    def document(self, lead, kind):
        writer = PdfWriter()
        for _ in range(3 if kind == 'client' else 1):
            writer.add_blank_page(width=595.44, height=841.92)
        result = io.BytesIO()
        writer.write(result)
        return self.doc, result.getvalue()

    def test_both_agreements_request_two_aadhaar_signatures(self):
        for kind, page in (("client", "3"), ("payment", "1")):
            with self.subTest(kind=kind):
                self.start("lead", kind, self.user)
                payload = self.provider.call_args.kwargs["json"]
                self.assertEqual([s["identifier"] for s in payload["signers"]],
                                 ["client@example.com", "sender@example.com"])
                self.assertEqual([s["sign_type"] for s in payload["signers"]], ["aadhaar", "aadhaar"])
                self.assertEqual(payload["signers"][1]["name"], "Sender")
                self.assertTrue(payload["notify_signers"])
                self.assertTrue(payload["send_sign_link"])
                self.assertFalse(payload["sequential"])
                for signer in payload["signers"]:
                    self.assertIn(page, payload["sign_coordinates"][signer["identifier"]])
                stored = self.documents.update_one.call_args.args[1]["$set"]["digio"]
                self.assertEqual(stored["senderUserId"], "sender-id")

    def test_invalid_or_duplicate_sender_fails_before_upload(self):
        for email in ("", "invalid", "CLIENT@example.com"):
            with self.subTest(email=email), self.assertRaises(HTTPException) as caught:
                self.start("lead", "client", {**self.user, "email": email})
            self.assertEqual(caught.exception.status_code, 400)
        self.provider.assert_not_called()
        self.documents.update_one.assert_not_called()

    def test_overseas_clients_use_manual_signing_for_both_agreements(self):
        self.lead["country"] = "Australia"
        for kind in ("client", "payment"):
            with self.subTest(kind=kind):
                result = self.start("lead", kind, self.user)
                self.assertEqual(result["method"], "manual")
                self.assertTrue(result["manualRequired"])
                self.assertEqual(result["clientCountry"], "Australia")
        self.provider.assert_not_called()
        self.documents.update_one.assert_not_called()

    def test_current_overseas_address_overrides_indian_default(self):
        self.lead.update(country="India", addresses=[
            {"addressType": "Permanent", "isDefault": True, "country": "India"},
            {"addressType": "Current", "country": "Australia"},
        ])
        result = self.start("lead", "client", self.user)
        self.assertEqual(result["method"], "manual")
        self.assertEqual(result["clientCountry"], "Australia")
        self.provider.assert_not_called()

    def test_missing_client_country_is_blocked_before_digio(self):
        self.lead.pop("country")
        with self.assertRaises(HTTPException) as caught:
            self.start("lead", "client", self.user)
        self.assertEqual(caught.exception.status_code, 400)
        self.assertIn("Add the client's country", caught.exception.detail)
        self.provider.assert_not_called()

    def test_international_client_uses_email_electronic_signing(self):
        for phone in ("+61 412345678", "0044 7700900123", "+1 9175550123"):
            for kind in ("client", "payment"):
                with self.subTest(phone=phone, kind=kind):
                    self.lead["phone"] = phone
                    result = self.start("lead", kind, self.user)
                    signers = self.provider.call_args.kwargs["json"]["signers"]
                    self.assertEqual(signers[0]["sign_type"], "electronic")
                    self.assertEqual(signers[0]["identifier"], "client@example.com")
                    self.assertEqual(signers[1]["sign_type"], "aadhaar")
                    self.assertEqual(result["signType"], "electronic")
                    self.assertEqual(self.documents.update_one.call_args.args[1]["$set"]["digio"]["signType"], "electronic")

    def test_preferred_contacts_override_flattened_fields(self):
        self.lead["phoneNumbers"] = [
            {"contactCode": "+91", "contactNumber": "9876543210"},
            {"contactCode": "+61", "contactNumber": "412345678", "isPreferred": True},
        ]
        self.lead["emailAddresses"] = [{"emailAddress": "preferred@example.com", "isPreferred": True}]
        result = self.start("lead", "client", self.user)
        self.assertEqual(result["signType"], "electronic")
        self.assertEqual(result["identifier"], "preferred@example.com")

    def test_international_missing_email_and_unknown_phone_are_rejected(self):
        for phone, email in (("+61 412345678", ""), ("+61 412345678", "bad@"), ("", "client@example.com")):
            self.lead.update(phone=phone, email=email)
            with self.subTest(phone=phone, email=email), self.assertRaises(HTTPException):
                self.start("lead", "client", self.user)
        self.provider.assert_not_called()

    def test_indian_phone_formats_and_mobile_fallback(self):
        for phone in ("+91 9876543210", "0091 9876543210", "919876543210", "9876543210"):
            self.lead.update(phone=phone, email="")
            result = self.start("lead", "client", self.user)
            self.assertEqual(result["signType"], "aadhaar")
            self.assertEqual(result["identifier"], "9876543210")

    def test_existing_email_request_keeps_method_after_contact_changes(self):
        self.doc["digio"] = {"documentId": "DID456", "identifier": "original@example.com", "signType": "electronic"}
        result = self.start("lead", "client", self.user)
        self.assertEqual(result["signType"], "electronic")
        self.assertTrue(result["reused"])
        self.provider.assert_not_called()

    def test_retry_reuses_original_request_and_client_identifier(self):
        self.doc["digio"] = {"documentId": "DID456", "identifier": "original@example.com", "accessToken": "saved"}
        result = self.start("lead", "client", self.user)
        self.assertEqual(result["documentId"], "DID456")
        self.assertEqual(result["identifier"], "original@example.com")
        self.provider.assert_not_called()


if __name__ == "__main__":
    unittest.main()
