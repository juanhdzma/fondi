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
    empty_view = client.get("/api/movimientos/vista?q=zzz").json()
    name = people[0]["nombre"]
    movement = client.post("/api/movimiento/preview", json={"persona": name, "tipo": "aporte", "monto": 10, "valor_total": 1000, "trm": 4000}).json()
    fund = client.get("/api/fondo/preview?valor_total=1000").json()
    conversion = client.post("/api/movimiento/conversion", json={"monto": 10, "monto_cop": 40000, "trm": 4000}).json()
    meta = everything["meta"]

    assert {
        "all": keys(everything), "fondo": keys(everything["fondo"]), "meta": keys(everything["meta"]),
        "tipo": keys(meta["tipos"][0]), "meta_periodo_movimientos": keys(meta["periodos_movimientos"][0]),
        "meta_periodo_grafica": keys(meta["periodos_grafica"][0]), "meta_retiro_total": keys(meta["retiro_total"]),
        "meta_rango_hero": keys(meta["rangos_hero"][0]), "meta_filtro_tipos_todos": keys(meta["filtro_tipos_todos"]),
        "fondo_ultima": keys(everything["fondo"]["ultima"]), "fondo_frescura": keys(everything["fondo"]["frescura"]),
        "resumen_paso": keys(summary["pasos"][0]),
        "preview_movimiento": keys(movement), "preview_fondo": keys(fund), "preview_conversion": keys(conversion),
        "vista_vacio": keys(empty_view["vacio"]), "vista_chip": keys(view["participantes"][0]),
        "resumen": keys(summary), "resumen_participante": keys(summary["participantes"][0]),
        "hero": keys(hero), "hero_range": keys(hero["rangos"]["todo"]), "hero_point": keys(hero["rangos"]["todo"]["puntos"][0]),
        "participante": keys(people[0]), "panel": keys(panel), "panel_lado": keys(panel["lados"][0]),
        "panel_punto": keys(panel["periodos"]["month"][0]),
        "vista": keys(view), "vista_grupo": keys(view["grupos"][0]), "vista_fila": keys(view["grupos"][0]["items"][0]),
    } == SHAPES
