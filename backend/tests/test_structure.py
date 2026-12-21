import ast
import collections
from pathlib import Path

import pytest

TEST_FILES = sorted(Path(__file__).parent.glob("test_*.py"))


@pytest.mark.parametrize("path", TEST_FILES, ids=lambda path: path.name)
def test_no_test_function_is_defined_twice_in_a_module(path):
    names = [node.name for node in ast.parse(path.read_text()).body if isinstance(node, ast.FunctionDef)]
    repeated = [name for name, count in collections.Counter(names).items() if count > 1]
    assert repeated == [], "the second definition silently replaces the first, so pytest never runs it"
