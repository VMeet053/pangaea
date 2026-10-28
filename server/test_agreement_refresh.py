"""Refresh saved agreements without changing documents sent for signing."""
import ast
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock


class AgreementRefreshTests(unittest.TestCase):
    def run_prepare(self, existing, regenerate=True):
        source = Path(__file__).parent / 'routes' / 'digio.py'
        tree = ast.parse(source.read_text(encoding='utf-8'))
        function = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'prepare_agreements')
        function.decorator_list = []
        function.args.defaults = []
        for arg in function.args.args:
            arg.annotation = None
        db = SimpleNamespace(leads=Mock(), documents=Mock())
        db.documents.find_one.return_value = existing
        storage = Mock()
        storage.put.return_value = 'new-file'
        payment = Mock(regenerate=regenerate)
        payment.model_dump.return_value = {'tokenAmount': '100', 'visaGrantAmount': '200'}
        namespace = dict(db=db, _lead=lambda *args: {'_id': 'lead'},
                         CATEGORIES={'payment': 'Payment Agreement'},
                         gridfs=SimpleNamespace(GridFS=lambda _: storage),
                         generate_agreement=Mock(return_value=b'%PDF-new'),
                         datetime=datetime, timezone=timezone, ObjectId=lambda value: value)
        exec(compile(ast.Module(body=[function], type_ignores=[]), str(source), 'exec'), namespace)
        result = namespace['prepare_agreements']('lead', payment, {'_id': 'user'})
        return db, storage, payment, result

    def test_refresh_replaces_saved_unsigned_pdf(self):
        db, storage, payment, result = self.run_prepare({'_id': 'doc', 'gridFsId': 'old-file'})
        storage.put.assert_called_once()
        db.documents.update_one.assert_called_once()
        self.assertEqual(result['created'], ['Payment Agreement'])
        self.assertEqual(db.documents.update_one.call_args.args[1]['$set']['gridFsId'], 'new-file')
        payment.model_dump.assert_called_once_with(exclude={'regenerate'})

    def test_preserves_pdf_sent_for_signing(self):
        db, storage, _, result = self.run_prepare({'_id': 'doc', 'digio': {'documentId': 'signed'}})
        storage.put.assert_not_called()
        db.documents.update_one.assert_not_called()
        self.assertEqual(result['preserved'], ['Payment Agreement'])

    def test_default_prepare_still_reuses_existing_pdf(self):
        _, storage, _, result = self.run_prepare({'_id': 'doc'}, regenerate=False)
        storage.put.assert_not_called()
        self.assertEqual(result['created'], [])


if __name__ == '__main__':
    unittest.main()
