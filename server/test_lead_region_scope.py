"""Regression tests for the profile-region boundary on shared leads."""
import ast
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock
from bson import ObjectId


class LeadRegionScopeTests(unittest.TestCase):
    def setUp(self):
        source = Path(__file__).parent / 'middleware' / 'auth.py'
        tree = ast.parse(source.read_text(encoding='utf-8'))
        nodes = [node for node in tree.body if isinstance(node, ast.FunctionDef)
                 and node.name in ('get_personal_lead_query', 'get_lead_scope_query')]
        self.india, self.australia = ObjectId(), ObjectId()
        branches = Mock()
        branches.find.return_value = [
            {'_id': self.india, 'country': 'India'},
            {'_id': self.australia, 'country': 'Australia'},
        ]
        activities = Mock()
        activities.distinct.return_value = [ObjectId()]
        namespace = {'db': SimpleNamespace(branches=branches, activities=activities), 'ObjectId': ObjectId}
        exec(compile(ast.Module(body=nodes, type_ignores=[]), str(source), 'exec'), namespace)
        self.scope = namespace['get_lead_scope_query']
        self.user = {'_id': ObjectId(), 'role': 'BRANCH_ADMIN', 'country': 'India', 'branchId': self.india}

    def test_shared_and_historical_access_cannot_bypass_region(self):
        query = self.scope(self.user)
        permissions, region = query['$and']
        self.assertIn('$or', permissions)
        self.assertEqual(region, {'branchId': {'$in': [self.india, str(self.india)]}})
        self.assertNotIn(self.australia, region['branchId']['$in'])

    def test_profile_country_wins_over_mismatched_branch(self):
        query = self.scope({**self.user, 'branchId': self.australia, 'country': ' india '})
        self.assertEqual(query['$and'][1]['branchId']['$in'], [self.india, str(self.india)])

    def test_region_applies_to_staff_and_directors(self):
        for role in ('DIRECTOR', 'ADMIN', 'BRANCH_ADMIN', 'HR', 'COUNSELLOR'):
            with self.subTest(role=role):
                query = self.scope({**self.user, 'role': role})
                self.assertEqual(query['$and'][1]['branchId']['$in'], [self.india, str(self.india)])

    def test_unknown_region_does_not_expose_any_leads(self):
        query = self.scope({**self.user, 'country': 'Unknown'})
        self.assertEqual(query['$and'][1], {'branchId': {'$in': []}})

    def test_ceo_retains_global_oversight(self):
        self.assertEqual(self.scope({**self.user, 'role': 'CEO'}), {})

    def test_legacy_user_without_country_keeps_existing_scope(self):
        query = self.scope({**self.user, 'country': None})
        self.assertIn('$or', query)
        self.assertNotIn('$and', query)


if __name__ == '__main__':
    unittest.main()
