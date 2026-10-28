import ast
from datetime import datetime, timezone
from html import escape
from pathlib import Path
from unittest import TestCase, main
from unittest.mock import Mock
from bson import ObjectId
from fastapi import HTTPException


class DocumentReminderTests(TestCase):
    def test_reference_artwork_is_shipped_and_names_are_escaped(self):
        from utils.reminder_template import pending_documents_email, ASSET_BASE
        html = pending_documents_email('<Client>', ['Passport & ID'])
        self.assertIn('Dear &lt;Client&gt;', html)
        self.assertIn('Passport &amp; ID', html)
        for name in ('header.png', 'footer.png'):
            self.assertIn(f'{ASSET_BASE}/{name}', html)
            self.assertTrue((Path(__file__).parent.parent / 'client/public/email/pending-documents-v1' / name).is_file())

    def setUp(self):
        node = next(n for n in ast.parse((Path(__file__).parent / 'routes/leads.py').read_text(encoding='utf-8')).body
                    if isinstance(n, ast.FunctionDef) and n.name == 'send_client_reminder')
        node.decorator_list = []
        node.args.defaults = []
        self.oid = ObjectId()
        self.user = {'_id': ObjectId()}
        self.db = Mock()
        self.db.leads.find_one.return_value = {'_id': self.oid, 'ownerId': self.user['_id'],
                                             'email': 'client@example.com', 'fullName': '<Client>'}
        self.sender = Mock(return_value=(True, 'Accepted'))
        scope = dict(ObjectId=ObjectId, HTTPException=HTTPException, db=self.db,
                     get_lead_scope_query=lambda user: {}, send_reminder_email=self.sender,
                     datetime=datetime, timezone=timezone, escape=escape)
        exec(compile(ast.Module(body=[node], type_ignores=[]), '<reminder>', 'exec'), scope)
        self.route = scope['send_client_reminder']
        self.payload = {'reminderType': 'DOCUMENT_REMINDER', 'recipientEmail': 'client@example.com',
                        'pendingItems': ['Passport', 'Educational Documents']}

    def test_selected_pending_documents_are_sent_and_logged(self):
        result = self.route(str(self.oid), self.payload, self.user)
        recipient, subject, html, text = self.sender.call_args.args
        self.assertEqual(recipient, 'client@example.com')
        self.assertIn('Pending documents', subject)
        for item in self.payload['pendingItems']:
            self.assertIn(item, html)
            self.assertIn(item, text)
        self.assertNotIn('Aadhaar Card', html)
        self.assertIn('&lt;Client&gt;', html)
        self.assertEqual(result['recipientEmail'], recipient)
        self.assertEqual(self.db.emailReminders.insert_one.call_args.args[0]['pendingItems'], self.payload['pendingItems'])

    def test_invalid_recipient_or_empty_list_never_sends(self):
        for changes in ({'recipientEmail': 'other@example.com'}, {'pendingItems': []}):
            with self.subTest(changes=changes), self.assertRaises(HTTPException):
                self.route(str(self.oid), {**self.payload, **changes}, self.user)
        self.sender.assert_not_called()

    def test_provider_failure_never_logs_success(self):
        self.sender.return_value = False, 'Provider rejected'
        with self.assertRaises(HTTPException) as error:
            self.route(str(self.oid), self.payload, self.user)
        self.assertEqual(error.exception.status_code, 502)
        self.db.emailReminders.insert_one.assert_not_called()


if __name__ == '__main__':
    main()
