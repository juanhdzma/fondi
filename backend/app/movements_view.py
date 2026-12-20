import math
import unicodedata
from datetime import date, timedelta

from . import messages
from .dates import SHORT_MONTHS, short_date
from .domain import MOVEMENT_PERIOD_DAYS, TIPO_LABELS
from .people import visible_names


def _plain(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", text)
    return "".join(c for c in decomposed if not unicodedata.combining(c)).lower()


def _withdrawal_share_pct(movimientos):
    shares: dict[str, float] = {}
    pct = []
    for m in movimientos:
        before = shares.get(m["persona"], 0.0)
        balance = before * m["precio_cuota_dia"]
        pct.append(m["monto"] / balance * 100 if balance > 0 else 0.0)
        shares[m["persona"]] = before + m["cuotas"]
    return pct


ROW_FIELDS = ("fecha", "persona", "tipo", "monto", "monto_cop", "trm_dia")


def _row(m, saldo_pct):
    saldo_pct = saldo_pct if m["tipo"] == "retiro" else None
    time = m["fecha"][11:16]
    return {
        **{field: m[field] for field in ROW_FIELDS},
        "monto_firmado": m["monto"] if m["tipo"] == "aporte" else -m["monto"],
        "saldo_pct": saldo_pct,
        "etiqueta_tipo": TIPO_LABELS[m["tipo"]][0],
        "cuando": f"{short_date(m['fecha'])}{', ' + time if time else ''}",
        "detalle": messages.movimiento_detalle(m["tipo"], saldo_pct, m["monto_cop"], m["trm_dia"]),
    }


def _group(month):
    title = SHORT_MONTHS[int(month[5:7]) - 1]
    return {"mes": month, "titulo": title.capitalize(), "anio": month[:4], "items": []}


def _matcher(query: str):
    text = _plain(query.strip())
    digits = "".join(c for c in query if c.isdigit())
    if not text:
        return lambda m: True
    return lambda m: text in _plain(m["persona"]) or bool(digits and digits in str(math.floor(m["monto"] + 0.5)))


def build_vista(movimientos, log, participantes, today: date, *, persona="", tipo="all", q="", periodo="todo"):
    visible = set(visible_names(log, movimientos))
    pct = _withdrawal_share_pct(movimientos)
    days = MOVEMENT_PERIOD_DAYS[periodo]
    since = (today - timedelta(days=days)).isoformat() if days else ""
    matches = _matcher(q)

    rows = [
        _row(m, pct[i])
        for i, m in enumerate(movimientos)
        if m["persona"] in visible
        and (not persona or m["persona"] == persona)
        and (tipo == "all" or m["tipo"] == tipo)
        and (not since or m["fecha"][:10] >= since)
        and matches(m)
    ]
    rows.sort(key=lambda m: m["fecha"], reverse=True)

    groups: list[dict] = []
    for row in rows:
        month = row["fecha"][:7]
        if not groups or groups[-1]["mes"] != month:
            groups.append(_group(month))
        groups[-1]["items"].append(row)
    for group in groups:
        group["conteo"] = f"{len(group['items'])} mov."

    chips = sorted((p for p in participantes if p["posicion"] is not None), key=lambda p: p["posicion"])
    return {"participantes": [{"nombre": p["nombre"], "activo": p["activo"]} for p in chips], "grupos": groups}
