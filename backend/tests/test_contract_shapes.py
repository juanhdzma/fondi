import json
from datetime import date
from pathlib import Path

from app.demo import seed_demo

SHAPES = json.loads((Path(__file__).parent / "fixtures" / "contract-shapes.json").read_text())


def keys(node):
    return sorted(node)


def test_every_read_endpoint_keeps_the_keys_the_frontend_types_mirror(client, today):
    today("2026-10-10")
    seed_demo(date(2026, 10, 10))
    everything = client.get("/api/all").json()
    summary = client.get("/api/resumen").json()
    hero = client.get("/api/grafica/hero").json()
    people = client.get("/api/participantes").json()
    panel = client.get(f"/api/participantes/{people[0]['nombre']}").json()
    view = client.get("/api/movimientos/vista").json()

    assert {
        "all": keys(everything), "fondo": keys(everything["fondo"]), "meta": keys(everything["meta"]),
        "tipo": keys(everything["meta"]["tipos"][0]),
        "resumen": keys(summary), "resumen_participante": keys(summary["participantes"][0]),
        "hero": keys(hero), "hero_range": keys(hero["rangos"]["todo"]), "hero_point": keys(hero["rangos"]["todo"]["puntos"][0]),
        "participante": keys(people[0]), "panel": keys(panel), "panel_lado": keys(panel["lados"][0]),
        "panel_punto": keys(panel["periodos"]["month"][0]),
        "vista": keys(view), "vista_grupo": keys(view["grupos"][0]), "vista_fila": keys(view["grupos"][0]["items"][0]),
    } == SHAPES
