from types import SimpleNamespace
import unittest
from unittest.mock import Mock
import ast
from datetime import datetime, timezone
from pathlib import Path
from utils.student_pipeline import ensure_student_case, student_service, PIPELINE_STAGES, STUDENT_PRODUCTS, STUDENT_SERVICE_PATTERN


class StudentPipelineTests(unittest.TestCase):
    def setUp(self):
        self.db = SimpleNamespace(immigration_cases=Mock())
        self.db.immigration_cases.find_one.return_value = None
        self.db.immigration_cases.update_one.return_value = SimpleNamespace(upserted_id='lead-id')
        self.lead = {'_id': 'lead-id', 'preferredVisa': 'Student', 'productLine': 'AUSTRALIA', 'ownerId': 'agent'}

    def test_student_lead_starts_in_intake_with_checklist(self):
        self.assertTrue(ensure_student_case(self.db, self.lead, 'creator'))
        call = self.db.immigration_cases.update_one.call_args
        self.assertTrue(call.kwargs['upsert'])
        case = call.args[1]['$setOnInsert']
        self.assertEqual(case['pipelineStage'], 'Intake')
        self.assertEqual(case['stage'], 'Intake')
        self.assertEqual(case['targetCountry'], 'Australia')
        self.assertEqual(case['assignedAgentId'], 'agent')
        self.assertEqual(len(case['documents']), 6)
        self.assertTrue(all(doc['status'] == 'Pending Upload' for doc in case['documents']))

    def test_visitor_lead_does_not_create_student_case(self):
        self.assertFalse(ensure_student_case(self.db, {**self.lead, 'preferredVisa': 'Visitor'}, 'creator'))
        self.db.immigration_cases.update_one.assert_not_called()

    def test_existing_case_keeps_progress_and_documents(self):
        self.db.immigration_cases.find_one.return_value = {'stage': 'Review', 'documents': [{'status': 'Approved'}]}
        self.assertFalse(ensure_student_case(self.db, self.lead, 'creator'))
        self.db.immigration_cases.update_one.assert_not_called()

    def test_concurrent_sync_does_not_reset_existing_case(self):
        self.db.immigration_cases.update_one.return_value = SimpleNamespace(upserted_id=None)
        self.assertFalse(ensure_student_case(self.db, self.lead, 'creator'))
        self.assertEqual(list(self.db.immigration_cases.update_one.call_args.args[1]), ['$setOnInsert'])

    def test_student_service_uses_its_destination_and_assignee(self):
        lead = {'_id': 'lead-id', 'preferredVisa': 'Visitor', 'services': [
            {'serviceType': 'Visitor Visa', 'productLine': 'CANADA'},
            {'serviceType': 'Student Visa', 'productLine': 'UK', 'assignTo': 'student-agent'},
        ]}
        self.assertTrue(ensure_student_case(self.db, lead, 'creator'))
        case = self.db.immigration_cases.update_one.call_args.args[1]['$setOnInsert']
        self.assertEqual(case['productLine'], 'UK')
        self.assertEqual(case['assignedAgentId'], 'student-agent')

    def test_empty_services_can_still_match_student_lead(self):
        self.assertEqual(student_service({'preferredVisa': 'Student Visa'}), {})
        self.assertIsNone(student_service({'services': []}))

    def test_legacy_student_packages_match_without_preferred_visa(self):
        for product in ('CANADA', 'USA', 'UK', 'AUSTRALIA'):
            with self.subTest(product=product):
                service = {'productLine': product, 'assignTo': 'student-agent'}
                lead = {'_id': 'lead-id', 'preferredVisa': '', 'services': [service]}
                self.assertEqual(student_service(lead), service)
                self.assertTrue(ensure_student_case(self.db, lead, 'creator'))
                case = self.db.immigration_cases.update_one.call_args.args[1]['$setOnInsert']
                self.assertEqual(case['productLine'], product)
                self.assertEqual(case['assignedAgentId'], 'student-agent')

    def test_display_label_and_whitespace_match(self):
        self.assertEqual(student_service({'serviceType': ' Application + Student Visa - (Canada) '}), {})
        self.assertEqual(student_service({'preferredVisa': ' student visa '}), {})

    def test_nonstudent_products_and_explicit_types_are_not_inferred(self):
        for lead in (
            {'productLine': 'EUROPE'},
            {'productLine': 'OTHER'},
            {'preferredVisa': 'Visitor', 'services': [{'productLine': 'CANADA'}]},
            {'services': [{'productLine': 'AUSTRALIA', 'serviceType': 'Work Permit'}]},
        ):
            with self.subTest(lead=lead):
                self.assertIsNone(student_service(lead))

    def test_multiple_services_choose_student_package(self):
        service = {'productLine': 'AUSTRALIA', 'assignTo': 'student-agent'}
        self.assertEqual(student_service({'services': [{'productLine': 'EUROPE'}, service]}), service)

    def test_repeated_sync_keeps_saved_stage(self):
        saved = {}
        def upsert(query, update, upsert):
            if saved:
                return SimpleNamespace(upserted_id=None)
            saved.update(update['$setOnInsert'])
            return SimpleNamespace(upserted_id='lead-id')
        self.db.immigration_cases.update_one.side_effect = upsert
        lead = {'_id': 'lead-id', 'services': [{'productLine': 'CANADA'}]}
        self.assertTrue(ensure_student_case(self.db, lead, 'creator'))
        saved['pipelineStage'] = 'Approved'
        saved['documents'][0]['status'] = 'Approved'
        self.assertFalse(ensure_student_case(self.db, lead, 'creator'))
        self.assertEqual(saved['pipelineStage'], 'Approved')
        self.assertEqual(saved['documents'][0]['status'], 'Approved')


class StudentSyncTests(unittest.TestCase):
    def test_sync_scans_legacy_packages_in_user_scope(self):
        tree = ast.parse((Path(__file__).parent / 'routes' / 'immigration.py').read_text(encoding='utf-8'))
        function = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'sync_student_leads')
        function.decorator_list = []
        function.args.defaults = []
        lead = {'_id': 'lead-id', 'services': [{'productLine': 'AUSTRALIA'}]}
        leads = Mock()
        leads.find.return_value = [lead]
        ensure = Mock(return_value=True)
        scope = {'branchId': 'allowed-branch'}
        namespace = dict(STUDENT_PRODUCTS=STUDENT_PRODUCTS, STUDENT_SERVICE_PATTERN=STUDENT_SERVICE_PATTERN,
                         get_lead_scope_query=lambda user: scope, db=SimpleNamespace(leads=leads), ensure_student_case=ensure)
        exec(compile(ast.Module(body=[function], type_ignores=[]), '<sync>', 'exec'), namespace)
        self.assertEqual(namespace['sync_student_leads']({'_id': 'agent'}), {'created': 1})
        query = leads.find.call_args.args[0]
        self.assertEqual(query['$and'][0], scope)
        alternatives = query['$and'][1]['$or']
        self.assertTrue(any('services.productLine' in condition for condition in alternatives))
        ensure.assert_called_once_with(namespace['db'], lead, 'agent')


class StageMoveTests(unittest.TestCase):
    def setUp(self):
        tree = ast.parse((Path(__file__).parent / 'routes' / 'immigration.py').read_text(encoding='utf-8'))
        function = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'update_case_stage')
        function.decorator_list = []
        function.args.defaults = []
        self.access = Mock()
        self.cases = Mock()
        class HttpError(Exception):
            def __init__(self, status_code, detail): self.status_code = status_code
        self.error = HttpError
        namespace = dict(PIPELINE_STAGES=PIPELINE_STAGES, HTTPException=HttpError,
                         get_immigration_case=self.access, ObjectId=lambda value: value,
                         datetime=datetime, timezone=timezone,
                         db=SimpleNamespace(immigration_cases=self.cases))
        exec(compile(ast.Module(body=[function], type_ignores=[]), '<stage>', 'exec'), namespace)
        self.move = namespace['update_case_stage']

    def test_next_stage_is_saved_in_both_fields(self):
        self.move('case', {'stage': 'Document Collection'}, {'_id': 'agent'})
        self.access.assert_called_once()
        fields = self.cases.update_one.call_args.args[1]['$set']
        self.assertEqual(fields['stage'], 'Document Collection')
        self.assertEqual(fields['pipelineStage'], 'Document Collection')

    def test_unauthorised_case_cannot_be_moved(self):
        self.access.side_effect = self.error(403, 'Access denied')
        with self.assertRaises(self.error):
            self.move('case', {'stage': 'Review'}, {'_id': 'agent'})
        self.cases.update_one.assert_not_called()

    def test_invalid_stage_is_rejected(self):
        with self.assertRaises(self.error):
            self.move('case', {'stage': 'Unknown'}, {'_id': 'agent'})
        self.cases.update_one.assert_not_called()


if __name__ == '__main__':
    unittest.main()
