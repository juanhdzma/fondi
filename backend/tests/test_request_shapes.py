import json
from pathlib import Path

from app.schemas import Fondo, FondoMovimiento, Movimiento, Participante

SHAPES = json.loads((Path(__file__).parent / "fixtures" / "request-shapes.json").read_text())


def test_the_request_bodies_keep_the_fields_the_frontend_builds():
    assert sorted(Movimiento.model_fields) == SHAPES["movimiento"]["campos"]
    assert sorted(FondoMovimiento.model_fields) == SHAPES["movimiento"]["fondo"]
    assert sorted(Fondo.model_fields) == SHAPES["fondo"]
    assert sorted(Participante.model_fields) == SHAPES["participante"]
