"""Startup must not restore deleted or deactivated branch admins."""
import ast
import os
from pathlib import Path
import unittest
from unittest.mock import MagicMock, patch


class StartupUsersTests(unittest.TestCase):
    def setUp(self):
        source = Path(__file__).with_name('app.py')
        tree = ast.parse(source.read_text(encoding='utf-8'))
        function = next(node for node in tree.body
                        if isinstance(node, ast.FunctionDef)
                        and node.name == '_do_seed_database')
        self.db = MagicMock()
        namespace = {'db': self.db, 'os': os, 'hash_password': lambda value: 'test-hash'}
        exec(compile(ast.Module(body=[function], type_ignores=[]), str(source), 'exec'), namespace)
        self.seed = namespace['_do_seed_database']

    def test_deleted_admin_stays_absent_across_restarts(self):
        self.db.users.find_one.side_effect = lambda query: (
            {'_id': 'ceo', 'role': 'CEO'} if query.get('role') == 'CEO' else None
        )
        with patch('builtins.print'):
            self.seed()
            self.seed()
        self.db.users.insert_one.assert_not_called()
        for call in self.db.users.update_one.call_args_list:
            self.assertEqual(call.args[0], {'_id': 'ceo'})

    def test_existing_admin_is_not_reactivated_or_reset(self):
        def find_user(query):
            if query.get('role') == 'CEO':
                return {'_id': 'ceo', 'role': 'CEO'}
            return {'_id': 'admin', 'isActive': False}
        self.db.users.find_one.side_effect = find_user
        with patch('builtins.print'):
            self.seed()
        self.db.users.insert_one.assert_not_called()
        for call in self.db.users.update_one.call_args_list:
            self.assertNotEqual(call.args[0], {'_id': 'admin'})

    def test_new_database_only_bootstraps_ceo(self):
        self.db.users.find_one.return_value = None
        self.db.branches.find_one.return_value = None
        with patch('builtins.print'):
            self.seed()
        self.db.users.insert_one.assert_called_once()
        self.assertEqual(self.db.users.insert_one.call_args.args[0]['role'], 'CEO')


class StartupLatencyTests(unittest.TestCase):
    def test_production_skips_maintenance_unless_explicitly_enabled(self):
        tree = ast.parse(Path(__file__).with_name('app.py').read_text(encoding='utf-8'))
        function = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'verify_and_seed_database')
        function.decorator_list = []
        for env, should_seed in (({'VERCEL': '1'}, False), ({'ENV': 'production'}, False),
                                 ({'VERCEL': '1', 'RUN_STARTUP_MAINTENANCE': '1'}, True), ({}, True)):
            with self.subTest(env=env), patch.dict(os.environ, env, clear=True), patch('builtins.print'):
                database, seed = MagicMock(), MagicMock()
                namespace = {'os': os, 'db': database, '_do_seed_database': seed}
                exec(compile(ast.Module(body=[function], type_ignores=[]), '<startup>', 'exec'), namespace)
                namespace['verify_and_seed_database']()
                self.assertEqual(seed.called, should_seed)
                self.assertEqual(database.command.called, should_seed)


if __name__ == '__main__':
    unittest.main()
