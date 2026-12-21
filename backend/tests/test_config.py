import pytest

from app.config import DEFAULT_ADMIN_PASSWORD, load_settings


@pytest.mark.parametrize("value,expected", [
    ("1", True), ("true", True), ("TRUE", True), ("yes", True), (" 1 ", True),
    ("0", False), ("no", False), ("", False), ("false", False), ("2", False),
])
@pytest.mark.parametrize("variable,attribute", [("TRUST_PROXY", "trust_proxy"), ("ENABLE_DOCS", "enable_docs")])
def test_opt_in_flags_only_accept_the_documented_truthy_values(monkeypatch, variable, attribute, value, expected):
    monkeypatch.setenv(variable, value)
    assert getattr(load_settings(), attribute) is expected


@pytest.mark.parametrize("variable,attribute", [("TRUST_PROXY", "trust_proxy"), ("ENABLE_DOCS", "enable_docs")])
def test_opt_in_flags_are_off_when_unset(monkeypatch, variable, attribute):
    monkeypatch.delenv(variable, raising=False)
    assert getattr(load_settings(), attribute) is False


@pytest.mark.parametrize("value,expected", [
    ("1", True), ("", True), ("0", False), ("false", False), ("no", False), (" NO ", False), ("False", False),
])
def test_static_is_served_unless_explicitly_disabled(monkeypatch, value, expected):
    monkeypatch.setenv("SERVE_STATIC", value)
    assert load_settings().serve_static is expected


@pytest.mark.parametrize("value,expected", [
    ("", []), (" , ", []), ("http://a", ["http://a"]), ("http://a, http://b ,", ["http://a", "http://b"]), ("*", ["*"]),
])
def test_allowed_origins_ignore_empty_entries(monkeypatch, value, expected):
    monkeypatch.setenv("ALLOWED_ORIGINS", value)
    assert load_settings().allowed_origins == expected


def test_log_level_is_upper_cased(monkeypatch):
    monkeypatch.setenv("LOG_LEVEL", "debug")
    assert load_settings().log_level == "DEBUG"


@pytest.mark.parametrize("value", ["", "   "])
def test_a_blank_admin_password_falls_back_to_the_default(monkeypatch, value):
    monkeypatch.setenv("ADMIN_PASSWORD", value)
    assert load_settings().admin_password == DEFAULT_ADMIN_PASSWORD


@pytest.mark.parametrize("value", ["24h", "nan", "inf", "-1", "-0.5"])
def test_an_invalid_backup_interval_stops_the_start_with_a_clear_message(monkeypatch, value):
    monkeypatch.setenv("BACKUP_INTERVAL_H", value)
    with pytest.raises(ValueError, match="BACKUP_INTERVAL_H debe ser un número finito >= 0"):
        load_settings()


@pytest.mark.parametrize("value,expected", [("0", 0.0), ("0.5", 0.5), ("24", 24.0)])
def test_a_valid_backup_interval_is_accepted(monkeypatch, value, expected):
    monkeypatch.setenv("BACKUP_INTERVAL_H", value)
    assert load_settings().backup_interval_h == expected


def test_an_unknown_log_level_stops_the_start_with_a_clear_message(monkeypatch):
    monkeypatch.setenv("LOG_LEVEL", "verbose")
    with pytest.raises(ValueError, match="LOG_LEVEL debe ser uno de"):
        load_settings()


def test_the_password_never_shows_in_the_settings_repr(monkeypatch):
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret-value")

    assert "s3cret-value" not in repr(load_settings())


@pytest.mark.parametrize("value", ["https://fondi.lan", "fondi.lan/app", "user@fondi.lan", "ok.lan,http://bad"])
def test_a_malformed_allowed_host_stops_the_start_instead_of_opening_a_hole(monkeypatch, value):
    monkeypatch.setenv("ALLOWED_HOSTS", value)
    with pytest.raises(ValueError, match="ALLOWED_HOSTS"):
        load_settings()


def test_allowed_hosts_are_lowercased_and_wildcards_survive(monkeypatch):
    monkeypatch.setenv("ALLOWED_HOSTS", " Fondi.LAN , *.example.com ")
    assert load_settings().allowed_hosts == ["fondi.lan", "*.example.com"]
