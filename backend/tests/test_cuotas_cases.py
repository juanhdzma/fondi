import json
from pathlib import Path

import pytest

from app.domain import TOLERANCIA_CUOTAS, DomainError, calcular_movimiento

CASES = json.loads((Path(__file__).parent / "fixtures" / "cuotas-cases.json").read_text())["cases"]


def run(case):
    return calcular_movimiento(
        case["tipo"], case["monto"], case["valor_fondo"], case["cuotas_actuales"], case["cuotas_retiro_total"],
    )


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_calculation_matches_the_reference_cases(case):
    if case.get("error"):
        with pytest.raises(DomainError):
            run(case)
        return
    result = run(case)
    for field, expected in case["expected"].items():
        assert getattr(result, field) == pytest.approx(expected, rel=1e-9, abs=1e-12), field


def test_shared_cases_use_the_backend_tolerance():
    assert {c["tolerancia"] for c in CASES} == {TOLERANCIA_CUOTAS}


def test_shared_cases_cover_errors_and_successes():
    assert any(c.get("error") for c in CASES) and any(not c.get("error") for c in CASES)
