import unicodedata

from . import messages
from .domain import AGREGAR, MOSTRAR, OCULTAR, QUITAR, DomainError
from .dates import by_fecha


def active_names(log):
    state = {}
    for p in by_fecha(log):
        if p["accion"] in (AGREGAR, QUITAR):
            state[p["nombre"]] = p["accion"]
    return [name for name, accion in state.items() if accion == AGREGAR]


def hidden_names(log):
    hidden = set()
    for p in by_fecha(log):
        if p["accion"] == OCULTAR:
            hidden.add(p["nombre"])
        elif p["accion"] == MOSTRAR:
            hidden.discard(p["nombre"])
    return hidden


def people_counts(log):
    active = set(active_names(log))
    return len(active), len(active & hidden_names(log))


def known_names(log, movimientos):
    names = active_names(log)
    seen = set(names)
    for m in movimientos:
        if m["persona"] not in seen:
            seen.add(m["persona"])
            names.append(m["persona"])
    return names


def visible_names(log, movimientos):
    hidden = hidden_names(log)
    return [name for name in known_names(log, movimientos) if name not in hidden]


def same_name(a, b):
    return unicodedata.normalize("NFKC", a).casefold() == unicodedata.normalize("NFKC", b).casefold()


def _find(name, candidates):
    exact = next((c for c in candidates if c == name), None)
    return exact or next((c for c in candidates if same_name(c, name)), None)


def resolve_active(name, log):
    found = _find(name, active_names(log))
    if found is None:
        raise DomainError(messages.participante_no_activo(name))
    return found


def resolve_action(name, accion, log, movement_names):
    known = list(dict.fromkeys([p["nombre"] for p in log] + list(movement_names)))
    if accion == AGREGAR:
        existing = _find(name, known)
        if existing is not None and (existing != name or name in active_names(log)):
            raise DomainError(messages.participante_ya_existe(existing))
        return name
    if accion == QUITAR:
        return resolve_active(name, log)
    found = _find(name, known)
    if found is None:
        raise DomainError(messages.participante_desconocido(name))
    return found
