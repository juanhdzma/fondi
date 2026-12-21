import unicodedata
from datetime import date

from . import labels, messages, panel_messages
from .dates import SHORT_MONTHS, range_cutoff, short_datetime
from .catalog import MOVEMENT_PERIOD_CUTOFFS, MOVEMENT_PERIOD_DEFAULT, MOVEMENT_TYPE_ALL, check_period
from .domain import check_enum
from .figures import signed
from .messages import TIPO_LABELS, half_up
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


ROW_FIELDS = ("id", "fecha", "persona", "tipo")


def _row(m, saldo_pct):
    return {
        **{field: m[field] for field in ROW_FIELDS},
        "monto_firmado": signed(m, m["monto"]),
        "etiqueta_tipo": TIPO_LABELS[m["tipo"]][0],
        "cuando": short_datetime(m["fecha"]),
        "detalle": messages.movimiento_detalle(m["tipo"], saldo_pct, m["monto_cop"], m["trm_dia"]),
    }


def _group(month):
    title = SHORT_MONTHS[int(month[5:7]) - 1]
    return {"mes": month, "titulo": title.capitalize(), "anio": month[:4], "items": []}


def _matcher(query: str):
    text = _plain(query.strip())
    if not text:
        return lambda m: True
    amount = text.replace(".", "").replace(",", "")
    if not amount.isdigit():
        return lambda m: text in _plain(m["persona"])
    return lambda m: text in _plain(m["persona"]) or amount in str(half_up(m["monto"]))


def validate_vista_query(tipo, periodo):
    if tipo != MOVEMENT_TYPE_ALL:
        check_enum(tipo, "tipo", labels.FIELD_LABELS["tipo"])
    check_period(periodo)


def build_vista(movimientos, log, participantes, today: date, *, persona="", tipo=MOVEMENT_TYPE_ALL, q="", periodo="todo"):
    visible = set(visible_names(log, movimientos))
    pct = _withdrawal_share_pct(movimientos)
    cutoff = range_cutoff(MOVEMENT_PERIOD_CUTOFFS[periodo], today)
    since = cutoff.isoformat() if cutoff else ""
    matches = _matcher(q)

    rows = [
        _row(m, pct[i])
        for i, m in enumerate(movimientos)
        if m["persona"] in visible
        and (not persona or m["persona"] == persona)
        and (tipo == MOVEMENT_TYPE_ALL or m["tipo"] == tipo)
        and (not since or m["fecha"][:10] >= since)
        and matches(m)
    ]
    rows.sort(key=lambda m: m["fecha"])
    rows.reverse()

    groups: list[dict] = []
    for row in rows:
        month = row["fecha"][:7]
        if not groups or groups[-1]["mes"] != month:
            groups.append(_group(month))
        groups[-1]["items"].append(row)
    for group in groups:
        group["conteo"] = panel_messages.conteo_movimientos(len(group["items"]))

    filtered = bool(persona or q.strip() or tipo != MOVEMENT_TYPE_ALL or periodo != MOVEMENT_PERIOD_DEFAULT)
    chips = sorted((p for p in participantes if p["posicion"] is not None), key=lambda p: p["posicion"])
    return {
        "participantes": [{"nombre": p["nombre"], "activo": p["activo"]} for p in chips],
        "grupos": groups,
        "vacio": None if groups else labels.sin_movimientos(filtered),
    }
