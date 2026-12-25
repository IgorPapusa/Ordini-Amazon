"""Integrazione Ordini Amazon: registro ordini salvato in un file JSON.

File dati:
- /config/ordini_amazon/ordini.json          (ordini)
- /config/ordini_amazon/impostazioni.json    (giorni di avviso di default)

API (richiedono autenticazione):
- GET  /api/ordini_amazon/lista                 -> {"ordini": [...], "aggiornato": "..."}
- POST /api/ordini_amazon/salva     {ordine}    -> aggiunge o modifica (chiave: nr)
- POST /api/ordini_amazon/elimina   {nr}        -> rimuove un ordine
- GET  /api/ordini_amazon/impostazioni          -> {"giorni_recensione": 6, "giorni_rimborso_lavorativi": 7}
- POST /api/ordini_amazon/impostazioni {...}    -> salva le impostazioni
- GET  /api/ordini_amazon/esporta              -> file .xlsx con tutti gli ordini

Migrazione una tantum: se il file ordini.json non esiste, importa gli eventi di
calendar.ordini_amazon (prima crea un backup del calendario).
"""
from __future__ import annotations

import asyncio
import base64
import json
import logging
import os
import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from aiohttp import web

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import HomeAssistantView, StaticPathConfig
from homeassistant.const import EVENT_HOMEASSISTANT_STARTED
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.core import HomeAssistant

_LOGGER = logging.getLogger(__name__)

DOMAIN = "ordini_amazon"
CALENDAR = "calendar.ordini_amazon"
DATA_DIR = "ordini_amazon"
FILE_NAME = "ordini.json"
SETTINGS_FILE = "impostazioni.json"
PROFILI_FILE = "profili.json"
LOCK_KEY = f"{DOMAIN}_lock"
FOTO_MAX_BYTES = 8 * 1024 * 1024
FOTO_EXT = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}

DEFAULT_IMPOSTAZIONI = {
    "giorni_recensione": 6,
    "giorni_rimborso_lavorativi": 7,
}


def _paths(hass: HomeAssistant) -> tuple[Path, Path]:
    base = Path(hass.config.path(DATA_DIR))
    return base, base / FILE_NAME


def _settings_path(hass: HomeAssistant) -> Path:
    return Path(hass.config.path(DATA_DIR)) / SETTINGS_FILE


def _read(path: Path) -> dict:
    if not path.exists():
        return {"ordini": [], "aggiornato": None}
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def _read_settings(path: Path) -> dict:
    """Legge le impostazioni, con i default per i valori mancanti."""
    out = dict(DEFAULT_IMPOSTAZIONI)
    if path.exists():
        try:
            with path.open(encoding="utf-8") as f:
                saved = json.load(f)
            for k in DEFAULT_IMPOSTAZIONI:
                if isinstance(saved, dict) and k in saved:
                    out[k] = saved[k]
        except ValueError:
            _LOGGER.warning("impostazioni.json non leggibile, uso i default")
    return out


def _write(path: Path, data: dict) -> None:
    """Scrittura atomica: file temporaneo e poi sostituzione."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def _parse_desc(desc: str) -> dict | None:
    try:
        d = json.loads(desc or "")
    except ValueError:
        return None
    if not isinstance(d, dict) or d.get("t") != "ord":
        return None
    d.pop("t", None)
    return d


async def _migra(hass: HomeAssistant, base: Path, path: Path) -> None:
    """Una sola volta: copia il calendario in un file e lo salva in ordini.json."""
    if path.exists():
        _LOGGER.info("ordini.json già presente, migrazione non necessaria")
        return
    if hass.states.get(CALENDAR) is None:
        _LOGGER.warning("Migrazione ordini: %s non disponibile, riprovo dopo l'avvio", CALENDAR)
        return

    oggi = date.today()
    try:
        resp = await hass.services.async_call(
            "calendar", "get_events",
            {
                "entity_id": CALENDAR,
                "start_date_time": "2015-01-01T00:00:00",
                "end_date_time": "2040-12-31T00:00:00",
            },
            blocking=True,
            return_response=True,
        )
        events = (resp or {}).get(CALENDAR, {}).get("events", [])
    except Exception as err:  # noqa: BLE001
        _LOGGER.warning("Migrazione ordini saltata, calendario non letto: %s", err)
        return

    backup = base / f"ordini_amazon_backup_{oggi.isoformat()}.json"
    _write(backup, {"calendario": CALENDAR, "eventi": events})

    ordini = []
    for e in events:
        d = _parse_desc(e.get("description") or "")
        if not d:
            continue
        if not d.get("data"):
            d["data"] = str(e.get("start") or "")[:10]
        ordini.append(d)
    ordini.sort(key=lambda x: x.get("nr") or 0)

    _write(path, {"ordini": ordini, "aggiornato": datetime.now().isoformat(timespec="seconds")})
    _LOGGER.info("Migrazione ordini completata: %d ordini, backup in %s", len(ordini), backup.name)


def _valida_impostazioni(body: dict) -> dict:
    """Accetta solo i due campi noti, interi tra 1 e 90. Solleva ValueError se non validi."""
    out = {}
    for k in DEFAULT_IMPOSTAZIONI:
        if k not in body:
            continue
        v = body[k]
        if isinstance(v, bool) or not isinstance(v, int) or not 1 <= v <= 90:
            raise ValueError(f"{k} deve essere un numero intero tra 1 e 90")
        out[k] = v
    return out


class OrdiniListaView(HomeAssistantView):
    url = "/api/ordini_amazon/lista"
    name = "api:ordini_amazon:lista"
    requires_auth = True

    async def get(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        _, path = _paths(hass)
        data = await hass.async_add_executor_job(_read, path)
        return self.json(data)


class OrdiniSalvaView(HomeAssistantView):
    url = "/api/ordini_amazon/salva"
    name = "api:ordini_amazon:salva"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        try:
            ordine = await request.json()
        except ValueError:
            return self.json_message("JSON non valido", status_code=400)
        if not isinstance(ordine, dict) or not ordine.get("nr"):
            return self.json_message("campo nr obbligatorio", status_code=400)

        _, path = _paths(hass)
        async with hass.data.setdefault(LOCK_KEY, asyncio.Lock()):
            data = await hass.async_add_executor_job(_read, path)
            prec = next((o for o in data.get("ordini", []) if o.get("nr") == ordine["nr"]), None)
            if prec is None or prec.get("stato") != ordine.get("stato") or not ordine.get("stato_ts"):
                if prec is None or prec.get("stato") != ordine.get("stato"):
                    ordine["stato_ts"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
                elif prec.get("stato_ts"):
                    ordine["stato_ts"] = prec["stato_ts"]
            lista = [o for o in data.get("ordini", []) if o.get("nr") != ordine["nr"]]
            lista.append(ordine)
            lista.sort(key=lambda x: x.get("nr") or 0)
            data = {"ordini": lista, "aggiornato": datetime.now().isoformat(timespec="seconds")}
            await hass.async_add_executor_job(_write, path, data)
        return self.json({"ok": True, "nr": ordine["nr"]})


class OrdiniEliminaView(HomeAssistantView):
    url = "/api/ordini_amazon/elimina"
    name = "api:ordini_amazon:elimina"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        try:
            body = await request.json()
            nr = body["nr"]
        except (ValueError, KeyError, TypeError):
            return self.json_message("campo nr obbligatorio", status_code=400)

        _, path = _paths(hass)
        async with hass.data.setdefault(LOCK_KEY, asyncio.Lock()):
            data = await hass.async_add_executor_job(_read, path)
            for o in data.get("ordini", []):
                if o.get("nr") == nr and o.get("foto_file"):
                    await hass.async_add_executor_job(_rimuovi_foto, hass, o["foto_file"])
            lista = [o for o in data.get("ordini", []) if o.get("nr") != nr]
            data = {"ordini": lista, "aggiornato": datetime.now().isoformat(timespec="seconds")}
            await hass.async_add_executor_job(_write, path, data)
        return self.json({"ok": True, "nr": nr})



COLONNE_EXCEL = [
    ("Nr", "nr", "t"), ("Data", "data", "t"), ("Venditore", "venditore", "t"),
    ("N. ordine", "ordine", "t"), ("Articolo", "articolo", "t"), ("ASIN", "asin", "t"),
    ("Tipologia", "tipo", "t"), ("Prezzo", "prezzo", "n"), ("Rimborso", "rimborso", "n"),
    ("Costo a carico", "costo", "n"), ("Stato", "stato", "t"), ("Ultima data", "ultima", "t"),
    ("Tasse PayPal coperte", "tasse", "t"), ("Profilo Amazon", "amazon", "t"),
    ("Profilo Telegram", "telegram", "t"), ("Profilo PayPal", "paypal", "t"),
    ("Canale", "canale", "t"), ("Note", "note", "t"), ("Link recensione", "link_recensione", "t"),
]


def _num_excel(v):
    if v is None or v == "":
        return None
    try:
        return float(str(v).replace(",", "."))
    except ValueError:
        return None


def _col_letter(i: int) -> str:
    out = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        out = chr(65 + r) + out
    return out


def _xml_esc(text) -> str:
    return (str(text).replace("&", "&amp;").replace("<", "&lt;")
            .replace(">", "&gt;").replace('"', "&quot;"))


def _costruisci_xlsx(ordini: list[dict]) -> bytes:
    """Crea un file .xlsx con la sola libreria standard (zipfile): nessuna rete richiesta."""
    import io
    import zipfile

    righe = []
    intestazione = "".join(
        f'<c r="{_col_letter(i)}1" t="inlineStr" s="1"><is><t>{_xml_esc(t)}</t></is></c>'
        for i, (t, _k, _ty) in enumerate(COLONNE_EXCEL)
    )
    righe.append(f'<row r="1">{intestazione}</row>')

    for n, o in enumerate(ordini, start=2):
        celle = []
        prezzo = _num_excel(o.get("prezzo"))
        rimb = _num_excel(o.get("rimborso"))
        costo = _num_excel(o.get("costo"))
        if costo is None and prezzo is not None and rimb is not None:
            costo = round(prezzo - rimb, 2)
        valori = dict(o, costo=costo)
        for i, (_t, k, ty) in enumerate(COLONNE_EXCEL):
            ref = f"{_col_letter(i)}{n}"
            v = valori.get(k)
            if ty == "n":
                num = _num_excel(v)
                if num is not None:
                    celle.append(f'<c r="{ref}" s="2"><v>{num}</v></c>')
                continue
            if v is None or v == "":
                continue
            celle.append(f'<c r="{ref}" t="inlineStr"><is><t xml:space="preserve">{_xml_esc(v)}</t></is></c>')
        righe.append(f'<row r="{n}">{"".join(celle)}</row>')

    ultima_col = _col_letter(len(COLONNE_EXCEL) - 1)
    larghezze = [8, 12, 16, 22, 36, 14, 14, 12, 12, 14, 16, 13, 16, 16, 16, 16, 22, 40, 36]
    cols = "".join(
        f'<col min="{i + 1}" max="{i + 1}" width="{w}" customWidth="1"/>'
        for i, w in enumerate(larghezze[:len(COLONNE_EXCEL)])
    )
    ultima_riga = len(ordini) + 1

    sheet = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<sheetViews><sheetView workbookViewId="0">'
        '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'
        '</sheetView></sheetViews>'
        f'<cols>{cols}</cols>'
        f'<sheetData>{"".join(righe)}</sheetData>'
        f'<autoFilter ref="A1:{ultima_col}{ultima_riga}"/>'
        '</worksheet>'
    )
    workbook = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets><sheet name="Ordini" sheetId="1" r:id="rId1"/></sheets></workbook>'
    )
    styles = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>'
        '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
        '<fills count="3"><fill><patternFill patternType="none"/></fill>'
        '<fill><patternFill patternType="gray125"/></fill>'
        '<fill><patternFill patternType="solid"><fgColor rgb="FFD9E7F7"/><bgColor indexed="64"/></patternFill></fill></fills>'
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        '<cellXfs count="3">'
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
        '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
        '</cellXfs></styleSheet>'
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        '</Types>'
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>'
    )
    wb_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        '</Relationships>'
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", content_types)
        z.writestr("_rels/.rels", rels)
        z.writestr("xl/workbook.xml", workbook)
        z.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        z.writestr("xl/styles.xml", styles)
        z.writestr("xl/worksheets/sheet1.xml", sheet)
    return buf.getvalue()


def _cartella_foto(hass: HomeAssistant) -> Path:
    """Cartella media 'Recensioni Amazon': cerca tra le cartelle media registrate, poi nei percorsi noti."""
    for nome, percorso in (getattr(hass.config, "media_dirs", None) or {}).items():
        if re.sub(r"[\s_-]", "", str(nome)).lower() == "recensioniamazon":
            return Path(percorso)
    for candidato in (Path("/media/Recensioni Amazon"), Path("/media/recensioni_amazon")):
        if candidato.is_dir():
            return candidato
    radice = Path("/media") if Path("/media").is_dir() else Path(hass.config.path("media"))
    return radice / DATA_DIR


def _rimuovi_foto(hass: HomeAssistant, nome: str) -> None:
    if not nome:
        return
    file = _cartella_foto(hass) / nome
    if file.is_file():
        file.unlink()


FOTO_TTL = {"Reso": timedelta(hours=1), "Rimborsato": timedelta(days=2)}


def _pulizia_foto_sync(hass: HomeAssistant) -> bool:
    """Rimuove gli screenshot di ordini Reso da 1 ora o Rimborsati da 2 giorni. Ritorna True se ha cambiato i dati."""
    _, path = _paths(hass)
    data = _read(path)
    ora = datetime.now(timezone.utc)
    cambiato = False
    for o in data.get("ordini", []):
        if not o.get("foto_file") or o.get("stato") not in FOTO_TTL:
            continue
        ts = o.get("stato_ts")
        if not ts:
            o["stato_ts"] = ora.isoformat(timespec="seconds")
            cambiato = True
            continue
        try:
            quando = datetime.fromisoformat(ts)
        except ValueError:
            continue
        if quando.tzinfo is None:
            quando = quando.replace(tzinfo=timezone.utc)
        if ora - quando >= FOTO_TTL[o["stato"]]:
            _rimuovi_foto(hass, o["foto_file"])
            o["foto_file"] = ""
            cambiato = True
    if cambiato:
        data["aggiornato"] = datetime.now().isoformat(timespec="seconds")
        _write(path, data)
    return cambiato


async def _pulizia_foto(hass: HomeAssistant, _now=None) -> None:
    async with hass.data.setdefault(LOCK_KEY, asyncio.Lock()):
        await hass.async_add_executor_job(_pulizia_foto_sync, hass)


def _nome_pulito(testo: str) -> str:
    t = re.sub(r'[\\/:*?"<>|\x00-\x1f]', "", str(testo or "")).strip().strip(".")
    return re.sub(r"\s+", " ", t)[:120]


def _salva_foto(hass: HomeAssistant, nr: int, dati: str, articolo: str, ordine: str, vecchio: str) -> str:
    """Salva lo screenshot come 'Articolo - NumeroOrdine.ext' nella cartella Recensioni Amazon."""
    m = re.match(r"^data:(image/[a-z]+);base64,(.+)$", dati, re.S)
    if not m or m.group(1) not in FOTO_EXT:
        raise ValueError("Formato non supportato: usa JPEG, PNG o WebP")
    raw = base64.b64decode(m.group(2), validate=True)
    if len(raw) > FOTO_MAX_BYTES:
        raise ValueError("Immagine troppo grande (massimo 8 MB)")
    cartella = _cartella_foto(hass)
    cartella.mkdir(parents=True, exist_ok=True)
    base = _nome_pulito(f"{articolo} - {ordine}" if ordine else f"{articolo} - {int(nr)}").strip(" -") or str(int(nr))
    nome = f"{base}.{FOTO_EXT[m.group(1)]}"
    if vecchio and vecchio != nome:
        vecchia = cartella / vecchio
        if vecchia.is_file():
            vecchia.unlink()
    tmp = cartella / (nome + ".tmp")
    tmp.write_bytes(raw)
    os.replace(tmp, cartella / nome)
    return nome


class OrdiniFotoView(HomeAssistantView):
    url = "/api/ordini_amazon/foto"
    name = "api:ordini_amazon:foto"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        try:
            body = await request.json()
            nr = int(body["nr"])
            dati = str(body["dati"])
            articolo = str(body.get("articolo") or "")
            ordine = str(body.get("ordine") or "")
            vecchio = str(body.get("vecchio") or "")
        except (ValueError, KeyError, TypeError, AttributeError):
            return self.json_message("campi nr e dati obbligatori", status_code=400)
        try:
            nome = await hass.async_add_executor_job(_salva_foto, hass, nr, dati, articolo, ordine, vecchio)
        except ValueError as err:
            return self.json_message(str(err), status_code=400)
        return self.json({"ok": True, "file": nome})


class OrdiniFotoGetView(HomeAssistantView):
    url = "/api/ordini_amazon/foto/{nr}"
    name = "api:ordini_amazon:foto_get"
    requires_auth = True

    async def get(self, request: web.Request, nr: str) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        _, path = _paths(hass)
        data = await hass.async_add_executor_job(_read, path)
        rec = next((o for o in data.get("ordini", []) if str(o.get("nr")) == str(nr)), None)
        if not rec or not rec.get("foto_file"):
            return web.Response(status=404)
        file = (await hass.async_add_executor_job(_cartella_foto, hass)) / rec["foto_file"]
        if not file.is_file():
            return web.Response(status=404)
        return web.FileResponse(file)


class OrdiniEsportaView(HomeAssistantView):
    url = "/api/ordini_amazon/esporta"
    name = "api:ordini_amazon:esporta"
    requires_auth = True

    async def get(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        _, path = _paths(hass)
        data = await hass.async_add_executor_job(_read, path)
        ordini = sorted(data.get("ordini", []), key=lambda x: x.get("nr") or 0)
        contenuto = await hass.async_add_executor_job(_costruisci_xlsx, ordini)
        return web.Response(
            body=contenuto,
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": 'attachment; filename="ordini_amazon.xlsx"'},
        )


def _profili_path(hass: HomeAssistant) -> Path:
    return Path(hass.config.path(DATA_DIR)) / PROFILI_FILE


def _read_profili(path: Path) -> list:
    if not path.exists():
        return []
    try:
        with path.open(encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, list) else []
    except ValueError:
        _LOGGER.warning("profili.json non leggibile")
        return []


def _valida_profili(body) -> list:
    if isinstance(body, dict):
        body = body.get("profili")
    if not isinstance(body, list) or len(body) > 200:
        raise ValueError("elenco profili non valido")
    out = []
    for p in body:
        if not isinstance(p, dict):
            raise ValueError("profilo non valido")
        nome = str(p.get("nome", "")).strip()[:60]
        if not nome:
            continue
        out.append({
            "nome": nome,
            "amazon": str(p.get("amazon", "")).strip()[:500],
            "paypal": str(p.get("paypal", "")).strip()[:200],
            "colore": str(p.get("colore", "")).strip()[:16],
        })
    return out


class ProfiliView(HomeAssistantView):
    url = "/api/ordini_amazon/profili"
    name = "api:ordini_amazon:profili"
    requires_auth = True

    async def get(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        data = await hass.async_add_executor_job(_read_profili, _profili_path(hass))
        return self.json(data)

    async def post(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        try:
            nuovi = _valida_profili(await request.json())
        except ValueError as err:
            return self.json_message(str(err), status_code=400)
        async with hass.data.setdefault(LOCK_KEY, asyncio.Lock()):
            await hass.async_add_executor_job(_write, _profili_path(hass), nuovi)
        return self.json(nuovi)


class ImpostazioniView(HomeAssistantView):
    url = "/api/ordini_amazon/impostazioni"
    name = "api:ordini_amazon:impostazioni"
    requires_auth = True

    async def get(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        data = await hass.async_add_executor_job(_read_settings, _settings_path(hass))
        return self.json(data)

    async def post(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        try:
            body = await request.json()
            if not isinstance(body, dict):
                raise ValueError("body non valido")
            nuove = _valida_impostazioni(body)
        except ValueError as err:
            return self.json_message(str(err), status_code=400)

        path = _settings_path(hass)
        async with hass.data.setdefault(LOCK_KEY, asyncio.Lock()):
            attuali = await hass.async_add_executor_job(_read_settings, path)
            attuali.update(nuove)
            await hass.async_add_executor_job(_write, path, attuali)
        return self.json(attuali)


CARD_URL = "/ordini_amazon_card"
CARD_FILE = "ordini-card.js"


def _versione_integrazione(directory: Path) -> str:
    with (directory / "manifest.json").open(encoding="utf-8") as f:
        return str(json.load(f).get("version", "0"))


async def _registra_card(hass: HomeAssistant) -> None:
    """Serve la card dall'integrazione e la carica nel frontend: nessuna risorsa da gestire a mano."""
    directory = Path(__file__).parent
    card = directory / "www" / CARD_FILE
    if not card.exists():
        _LOGGER.warning("Card %s non trovata, la card non sarà caricata", card)
        return
    versione = await hass.async_add_executor_job(_versione_integrazione, directory)
    await hass.http.async_register_static_paths(
        [StaticPathConfig(f"{CARD_URL}/{CARD_FILE}", str(card), False)]
    )
    add_extra_js_url(hass, f"{CARD_URL}/{CARD_FILE}?v={versione}")


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    base, path = _paths(hass)
    await hass.async_add_executor_job(base.mkdir, 0o755, True, True)
    await _registra_card(hass)
    hass.http.register_view(OrdiniListaView())
    hass.http.register_view(OrdiniSalvaView())
    hass.http.register_view(OrdiniEliminaView())
    hass.http.register_view(ImpostazioniView())
    hass.http.register_view(ProfiliView())
    hass.http.register_view(OrdiniEsportaView())
    hass.http.register_view(OrdiniFotoView())
    hass.http.register_view(OrdiniFotoGetView())

    async def _pulizia_periodica(now=None) -> None:
        await _pulizia_foto(hass)

    async_track_time_interval(hass, _pulizia_periodica, timedelta(minutes=10))

    async def _migra_dopo_avvio(_event=None) -> None:
        await _migra(hass, base, path)

    if hass.is_running:
        await _migra_dopo_avvio()
    else:
        hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, _migra_dopo_avvio)

    _LOGGER.info("Integrazione ordini_amazon caricata")
    return True
