"""
Durchlauf im Browser für die Bereiche zum Mitmachen (Etappe 3) – Playwright, Python.
WebKit und Chromium, Bildschirm (1440×900) und iPhone-Profil, in me, en und de.

  Poruke:      schreiben (Enter / Knopf), mehrzeilig, doppeltes Enter, Anhang (erlaubt, zu groß, falscher Typ),
               herunterladen, Antwort von „ApexStack“ erscheint (von außen eingespielt), als gelesen gemeldet,
               Senden scheitert → erneut senden / verwerfen, ältere nachladen, Ungelesen-Marke in der Navigation,
               Abholen ruht bei unsichtbarem Fenster, Eingabefeld über der unteren Leiste und der Tastatur
  Fajlovi:     hochladen (erlaubt, zu groß, falscher Typ, Inhalt passt nicht), Projekt und Art, Filter, herunterladen
  Ponude:      Angebot annehmen (Rückfrage, Erfolg, „schon beantwortet“ = 409), PDF von Angebot und Rechnung
  Odobrenja:   Änderungen wünschen (Pflichtkommentar), freigeben
  Podešavanja: Sprache, E-Mail-Mitteilungen, Passwort ändern (falsch, richtig, andere Sitzung endet), überall abmelden
  dazu:        Tastatur, „Bewegung reduzieren“, Breiten 320/393/768/1024/1440 ohne seitliches Überstehen, Konsole

Voraussetzung: Der Server läuft im Beispielmodus (npm run dev). Der Durchlauf legt je Lauf ein eigenes Konto an
(mitmachen+<zufall>@test.example) und setzt Angebot und Freigabe des Beispielkunden „test“ in den Beispieldaten
(.data/mock.json) zurück; seine eingespielten Nachrichten und hochgeladenen Dateien räumt er am Ende jedes Laufs
wieder weg. Die Konten des Panels und alle anderen Daten bleiben unberührt.

Aufruf (aus dem Projektordner):
  <python mit playwright> -I tests/browser/mitmachen.py --out .data/screenshots/mitmachen
        [--base http://localhost:3020] [--browser webkit|chromium|beide] [--profile desktop|iphone|beide]
        [--lang me|en|de|alle] [--lange]      (--lange: wartet einmal die 60 s der Ungelesen-Marke ab)

Ergebnis: Bildschirmfotos und bericht.json im Ausgabeordner; Rückgabewert 1, wenn etwas nicht stimmt.
"""
import argparse
import json
import os
import re
import secrets
import struct
import subprocess
import sys
import tempfile
import time
import zlib

from playwright.sync_api import sync_playwright

# Absenden über den Namen des Knopfs – der Sprachumschalter ist auch ein Submit-Knopf
REGISTER_BUTTON = re.compile(r"^(Otvori nalog|Open account|Konto eröffnen)$")
LOGIN_BUTTON = re.compile(r"^(Prijavi se|Sign in|Anmelden)$")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WIDTHS = [320, 393, 768, 1024, 1440]
PASSWORD = "probna-lozinka-2026"
NEW_PASSWORD = "nova-probna-lozinka-2026"
OFFER = "P-2026-0012"
APPROVAL = "90000000-0000-4000-8000-000000000001"
PROJECT_WEB = "a0000000-0000-4000-8000-000000000001"
MARK = "[probni lauf]"  # steht in jeder eingespielten Nachricht – zum Aufräumen am Ende


def sh(*args):
    return subprocess.run(args, cwd=ROOT, capture_output=True, text=True, check=True).stdout


def invite(customer, email, name):
    out = sh("npm", "run", "--silent", "mock:invite", "--", "--customer", customer, "--email", email, "--name", name)
    match = re.search(r"(https?://\S+/registracija\?t=[A-Za-z0-9_-]+)", out)
    if not match:
        raise RuntimeError("kein Einladungslink in der Ausgabe")
    return match.group(1)


def reply(customer, *args):
    """Antwort von „ApexStack“ einspielen – so, als hätte Leo in der Control-Center-App geantwortet."""
    return sh("npm", "run", "--silent", "mock:reply", "--", "--customer", customer, *args)


def mock_path():
    return os.path.join(ROOT, os.environ.get("APEX_CC_MOCK_PATH", ".data/mock.json"))


def edit_mock(change):
    """Beispieldaten ändern (lesen – ändern – in einem Zug ersetzen), wie es die Skripte des Projekts tun."""
    path = mock_path()
    with open(path, encoding="utf-8") as f:
        state = json.load(f)
    change(state)
    tmp = f"{path}.{os.getpid()}.py.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f, indent=2, ensure_ascii=False)
    os.replace(tmp, path)


def reset_decisions():
    """Angebot und Freigabe des Beispielkunden wieder offen – damit jeder Lauf sie beantworten kann."""

    def change(state):
        state.get("offers", {}).pop(f"test:{OFFER}", None)
        state.get("approvals", {}).pop(APPROVAL, None)

    edit_mock(change)


def tidy_chat():
    """Die vielen eingespielten Nachrichten dieses Durchlaufs wieder entfernen."""

    def change(state):
        for chat in state.get("chat", {}).values():
            chat["messages"] = [m for m in chat.get("messages", []) if MARK not in m.get("text", "")]

    edit_mock(change)


TEST_UPLOADS = {"logo-firme.png", "fotografija-lokala.png", "tekst-za-pocetnu.txt", "katalog-24mb.pdf", "prevuceno.txt"}


def tidy_files():
    """Die Dateien, die dieser Durchlauf hochgeladen hat, wieder entfernen (Einträge und Inhalt)."""
    removed = []

    def change(state):
        for key, files in state.get("files", {}).items():
            keep = []
            for f in files:
                if f.get("name") in TEST_UPLOADS and f.get("uploaderName") == "Ana Test":
                    removed.append(f.get("id", ""))
                else:
                    keep.append(f)
            state["files"][key] = keep

    edit_mock(change)
    folder = os.path.join(os.path.dirname(mock_path()), "mock-files")
    for file_id in removed:
        if re.fullmatch(r"[0-9a-f-]{36}", file_id):
            try:
                os.remove(os.path.join(folder, file_id))
            except FileNotFoundError:
                pass


def make_files(folder):
    """Kleine Beispieldateien: erlaubt, falscher Typ, falscher Inhalt, zu groß."""

    def png(path):
        raw = b"".join(b"\x00" + b"\xff\x5a\x1f" * 2 for _ in range(2))

        def chunk(kind, data):
            body = struct.pack(">I", len(data)) + kind + data
            return body + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

        data = (
            b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", 2, 2, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw))
            + chunk(b"IEND", b"")
        )
        with open(path, "wb") as f:
            f.write(data)

    files = {name: os.path.join(folder, name) for name in [
        "logo-firme.png", "fotografija-lokala.png", "tekst-za-pocetnu.txt", "program.exe", "lazna-slika.png",
        "preveliki-katalog.pdf", "katalog-24mb.pdf",
    ]}
    png(files["logo-firme.png"])
    png(files["fotografija-lokala.png"])
    with open(files["tekst-za-pocetnu.txt"], "w", encoding="utf-8") as f:
        f.write("Dobro došli!\nOvo je tekst za početnu stranicu.\n")
    with open(files["program.exe"], "wb") as f:
        f.write(b"MZ\x90\x00 nije dozvoljeno")
    with open(files["lazna-slika.png"], "wb") as f:
        f.write(b"ovo nije slika")
    for name, megabytes in (("preveliki-katalog.pdf", 26), ("katalog-24mb.pdf", 24)):
        with open(files[name], "wb") as f:
            f.write(b"%PDF-1.4\n")
            f.seek(megabytes * 1024 * 1024)
            f.write(b"\n%%EOF\n")
    return files


class Run:
    def __init__(self, page, out, name, base, mobile, lang, files):
        self.webkit = name.startswith("webkit")
        self.page = page
        self.out = out
        self.name = name
        self.base = base
        self.mobile = mobile
        self.lang = lang
        self.files = files
        self.problems = []
        self.console = []
        self.shots = []
        self.step = 0
        self.shooting = False
        self.shot_until = 0.0
        self.expect_failed = False
        self.tool_noise = 0
        self.watch(page)

    # ---- Beobachten ---------------------------------------------------------------------------
    def watch(self, page):
        page.on("console", self.on_console)
        page.on("pageerror", lambda e: self.console.append(f"pageerror (nach Foto {self.step}, {page.url}): {e}"))
        page.on("requestfailed", self.on_failed)

    def on_console(self, message):
        if message.type not in ("error", "warning"):
            return
        text = message.text
        if "Download the React DevTools" in text:
            return
        # Playwright legt in WebKit für jedes Bildschirmfoto kurz ein eigenes Stylesheet in die Seite; die strenge CSP
        # des gebauten Servers weist es ab. Die Meldung kommt manchmal erst kurz nach dem Foto an.
        if "Refused to apply a stylesheet" in text and (self.shooting or time.time() < self.shot_until):
            self.tool_noise += 1
            return
        # absichtlich ausgelöste Fehlerantworten (400, 403, 409, 413, 415, abgebrochenes Senden) meldet der Browser selbst
        if self.expect_failed and ("Failed to load resource" in text or "status of 4" in text or "access control checks" in text):
            return
        where = message.location or {}
        self.console.append(f"{message.type} (nach Foto {self.step}, {where.get('url', '')}:{where.get('lineNumber', '')}): {text}")

    def on_failed(self, request):
        failure = request.failure or ""
        if self.expect_failed:
            return
        if "cancel" in failure.lower() or "abort" in failure.lower() or "NS_BINDING" in failure:
            return
        # ein Download beendet das Laden der Seite „ohne Antwort“ – das ist kein Fehler
        if "/download" in request.url or request.url.endswith("/pdf"):
            return
        self.console.append(f"requestfailed: {request.url} {failure}")

    def check(self, ok, text):
        if not ok:
            self.problems.append(text)
            print(f"   ✗ {text}")

    # ---- Bildschirmfotos ----------------------------------------------------------------------
    def capture(self, file, full_page=False):
        self.shooting = True
        try:
            self.page.screenshot(path=os.path.join(self.out, file), full_page=full_page)
            self.page.wait_for_timeout(150)
        finally:
            self.shooting = False
            self.shot_until = time.time() + 1.5
        self.shots.append(file)

    def shot(self, label, full=True):
        self.step += 1
        file = f"{self.name}-{self.step:02d}-{label}.png"
        self.page.wait_for_timeout(250)
        if not self.mobile:
            self.capture(file, full_page=full)
            return
        self.capture(file)
        height = self.page.evaluate("document.documentElement.scrollHeight - window.innerHeight")
        if full and height > 200:
            self.page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
            self.page.wait_for_timeout(250)
            self.capture(file.replace(".png", "-unten.png"))
            self.page.evaluate("window.scrollTo(0, 0)")

    # ---- Helfer -------------------------------------------------------------------------------
    def goto(self, path):
        url = path if path.startswith("http") else self.base + path
        self.page.goto(url, wait_until="networkidle")

    def wait_js(self, expression, timeout=15, what=None):
        deadline = time.time() + timeout
        while time.time() < deadline:
            try:
                if self.page.evaluate(expression):
                    return True
            except Exception:  # noqa: BLE001 – Seite lädt gerade neu
                pass
            self.page.wait_for_timeout(100)
        self.check(False, f"nicht eingetreten: {what or expression}")
        return False

    def tab(self, back=False):
        key = "Alt+Tab" if self.webkit else "Tab"
        self.page.keyboard.press(f"Shift+{key}" if back else key)

    def overflow(self, label):
        original = self.page.viewport_size
        widths = [original["width"]] if self.mobile else WIDTHS
        for width in widths:
            if not self.mobile:
                self.page.set_viewport_size({"width": width, "height": 900})
                self.page.wait_for_timeout(150)
            extra = self.page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            self.check(extra == 0, f"{label}: steht bei {width}px um {extra}px seitlich über")
        if not self.mobile:
            self.page.set_viewport_size(original)
            self.page.wait_for_timeout(150)

    def html_lang(self):
        return self.page.evaluate("document.documentElement.lang")

    def api(self, path, method="GET", body=None):
        """Aufruf eines Route-Handlers aus der Seite heraus (gleiche Herkunft, mit Sitzung)."""
        script = """async ([path, method, body]) => {
            const r = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
            let json = null; try { json = await r.json(); } catch {}
            return { status: r.status, json };
        }"""
        return self.page.evaluate(script, [path, method, body])

    def reopen(self):
        """Angebot und Freigabe wieder öffnen. Das Panel merkt sich Listen je Benutzer bis zu einer Minute; ein
        schreibender Aufruf dieses Benutzers verwirft sie (hier: „gelesen bis 1“, was nie etwas zurückstellt)."""
        reset_decisions()
        self.api("/api/chat/read", "POST", {"upTo": "1"})

    def download(self, locator):
        with self.page.expect_download(timeout=20000) as info:
            locator.click()
        download = info.value
        target = os.path.join(tempfile.mkdtemp(prefix="apex-dl-"), "datei")
        download.save_as(target)
        with open(target, "rb") as f:
            return download.suggested_filename, f.read()

    # ---- Konto --------------------------------------------------------------------------------
    def register(self, email, name="Ana Test"):
        link = invite("test", email, name)
        self.goto(link[link.index("/registracija"):])
        self.page.fill('input[name="password"]', PASSWORD)
        self.page.fill('input[name="passwordRepeat"]', PASSWORD)
        self.page.get_by_role("button", name=REGISTER_BUTTON).click()
        self.page.wait_for_url(self.base + "/", timeout=20000)

    def set_language(self, lang):
        self.goto("/podesavanja")
        button = self.page.locator(f'button[data-lang="{lang}"]')
        if button.get_attribute("aria-pressed") != "true":
            button.click()
            self.page.wait_for_load_state("networkidle")
        expected = {"me": "sr-Latn-ME", "en": "en-GB", "de": "de-DE"}[lang]
        self.wait_js(f"document.documentElement.lang === '{expected}'", what=f"Sprache {lang}")
        self.check(self.page.locator(f'button[data-lang="{lang}"]').get_attribute("aria-pressed") == "true", "Sprache: gewählte Sprache ist nicht markiert")

    # ---- Poruke -------------------------------------------------------------------------------
    def send_button(self):
        return self.page.locator("main form button[type=submit]")

    def send(self, text):
        box = self.page.locator("main textarea")
        box.fill(text)
        if self.mobile:
            self.send_button().click()
        else:
            box.press("Enter")

    def message_count(self, text):
        return self.page.locator("[data-chat-list] [data-message-id]", has_text=text).count()

    def chat(self, email):
        page = self.page
        stamp = secrets.token_hex(3)
        # vor dem Öffnen eine Antwort einspielen: Sie ist ungelesen → Marke „neu“ und Zahl in der Navigation
        reply("test", f"Dobro došli u zonu! {MARK} {stamp}")
        self.goto("/")
        self.wait_js("document.querySelectorAll('[data-unread-badge]').length > 0", what="Ungelesen-Marke in der Navigation")
        badge = page.locator("[data-unread-badge]:visible").first
        self.check(badge.count() == 1 and re.match(r"^\d+", badge.inner_text().strip() or "x") is not None, "Ungelesen-Marke zeigt keine Zahl")
        self.shot("start-mit-marke", full=False)

        self.goto("/poruke")
        self.check(page.locator("h1").count() == 1, "Poruke: genau eine Hauptüberschrift erwartet")
        self.check(page.locator("[data-unread-marker]").count() == 1, "Poruke: Marke „neu“ vor der ersten ungelesenen Nachricht fehlt")
        self.shot("poruke", full=False)

        # Reihenfolge: älteste oben, neueste unten; eigene rechts, ApexStack links
        ids = page.locator("[data-chat-list] [data-message-id]").evaluate_all("els => els.map(e => e.dataset.messageId)")
        self.check(ids == sorted(ids, key=int) and len(ids) >= 3, f"Poruke: Reihenfolge stimmt nicht ({ids[-5:]})")
        sides = page.evaluate(
            """() => { const list = document.querySelector('[data-chat-list]').getBoundingClientRect(); const mid = list.left + list.width / 2;
                 return [...document.querySelectorAll('[data-chat-list] [data-message-id]')].map(li => { const b = li.querySelector('div').getBoundingClientRect(); return [li.dataset.from, (b.left + b.width / 2) < mid]; }); }"""
        )
        self.check(all((who == "apexstack") == left for who, left in sides), "Poruke: eigene Nachrichten stehen nicht rechts bzw. ApexStack nicht links")
        times = page.locator("[data-chat-list] time").evaluate_all("els => els.map(e => e.textContent)")
        self.check(all(re.match(r"^\d\d:\d\d$", t or "") for t in times), "Poruke: Uhrzeit nicht im Format HH:MM")
        if page.locator('[data-message-id="1001"]').count() == 1:  # nur unter den letzten 50 Nachrichten zu sehen
            self.check(page.locator('[data-message-id="1001"][data-status="read"]').count() == 1, "Poruke: Gelesen-Anzeige an der gelesenen Nachricht fehlt")
        self.check(page.locator('[data-chat-list] [data-from="customer"][data-status]').count() > 0, "Poruke: eigene Nachrichten ohne Stand (gesendet/gelesen)")

        # die ungelesene Nachricht ist zu sehen → wird als gelesen gemeldet, die Marke in der Navigation verschwindet
        self.wait_js("fetch('/api/chat/unread').then(r => r.json()).then(j => j.unread === 0)", timeout=12, what="gelesen gemeldet")
        self.wait_js("document.querySelectorAll('[data-unread-badge]').length === 0", what="Ungelesen-Marke verschwindet nach dem Lesen")

        # schreiben
        stamp = f"{MARK} {stamp}"
        first = f"Zdravo! Imam pitanje u vezi sa sajtom. {stamp}"
        self.send(first)
        self.wait_js(f"document.querySelectorAll('[data-chat-list] [data-message-id][data-from=customer]').length > 0 && document.querySelector('[data-chat-list]').innerText.includes({json.dumps(first)})", what="eigene Nachricht erscheint")
        page.wait_for_timeout(600)
        self.check(page.locator("[data-pending]").count() == 0, "Poruke: Nachricht bleibt „wird gesendet“")
        self.check(page.locator("main textarea").input_value() == "", "Poruke: Eingabefeld nach dem Senden nicht leer")
        self.check(self.message_count(first) == 1, "Poruke: Nachricht nicht genau einmal in der Liste")

        coarse = page.evaluate("window.matchMedia('(pointer: coarse)').matches")
        box = page.locator("main textarea")
        if not self.mobile:
            # Umschalt+Enter = neue Zeile, Enter sendet; zweimal Enter hintereinander sendet nur einmal
            box.fill("")
            box.type(f"Prvi red {stamp}")
            box.press("Shift+Enter")
            box.type("drugi red")
            self.check(box.input_value() == f"Prvi red {stamp}\ndrugi red", "Poruke: Umschalt+Enter macht keine neue Zeile")
            box.press("Enter")
            box.press("Enter")
            self.wait_js(f"document.querySelector('[data-chat-list]').innerText.includes('Prvi red {stamp}')", what="mehrzeilige Nachricht erscheint")
            page.wait_for_timeout(800)
            self.check(self.message_count(f"Prvi red {stamp}") == 1, "Poruke: doppeltes Enter hat doppelt gesendet")
            shown = page.locator("[data-chat-list] [data-message-id]", has_text=f"Prvi red {stamp}").locator("p").first.inner_text()
            self.check("\n" in shown, "Poruke: Zeilenumbruch wird nicht angezeigt")
        else:
            # am Handy macht Enter eine neue Zeile – gesendet wird mit dem Knopf
            self.check(coarse, "iPhone-Profil meldet keine Finger-Bedienung (pointer: coarse)")
            box.fill(f"Prvi red {stamp}")
            box.press("Enter")
            page.wait_for_timeout(300)
            self.check(self.message_count(f"Prvi red {stamp}") == 0, "Poruke (Handy): Enter hat gesendet statt eine Zeile zu beginnen")
            box.type("drugi red")
            button = self.send_button()
            button.dblclick()
            self.wait_js(f"document.querySelector('[data-chat-list]').innerText.includes('Prvi red {stamp}')", what="mehrzeilige Nachricht erscheint")
            page.wait_for_timeout(800)
            self.check(self.message_count(f"Prvi red {stamp}") == 1, "Poruke (Handy): doppeltes Antippen hat doppelt gesendet")

        # Anhänge: zwei erlaubte, ein falscher Typ, eine zu große Datei
        box.fill(f"Šaljem logo i tekst. {stamp}")
        page.set_input_files("input[data-chat-file-input]", [self.files[n] for n in ["logo-firme.png", "tekst-za-pocetnu.txt", "program.exe", "preveliki-katalog.pdf"]])
        self.wait_js("document.querySelectorAll('main form [data-upload-status=done]').length === 2", what="zwei Anhänge hochgeladen")
        self.check(page.locator('main form [data-upload-status="failed"]').count() == 2, "Poruke: falscher Typ und zu große Datei nicht als Fehler gezeigt")
        self.shot("poruke-anhaenge", full=False)
        self.send_button().click(force=True)  # mit fehlerhaften Dateien wird nicht gesendet – ein Hinweis erscheint
        page.wait_for_timeout(300)
        self.check(page.locator("main form p[role=status]").inner_text().strip() != "", "Poruke: Hinweis bei fehlerhaften Anhängen fehlt")
        self.check(self.message_count(f"Šaljem logo i tekst. {stamp}") == 0, "Poruke: trotz fehlerhafter Anhänge gesendet")
        for _ in range(2):
            page.locator('main form [data-upload-status="failed"] button').last.click()
        self.send_button().click()
        self.wait_js("document.querySelectorAll('[data-chat-list] [data-from=customer] a[download]').length >= 2", what="Nachricht mit Anhängen erscheint")
        page.wait_for_timeout(500)
        self.check(page.locator("main form [data-upload-status]").count() == 0, "Poruke: Anhänge bleiben nach dem Senden im Eingabebereich")
        name, data = self.download(page.locator('[data-chat-list] a[download]', has_text="tekst-za-pocetnu.txt").last)
        self.check(name == "tekst-za-pocetnu.txt" and "Dobro došli!" in data.decode("utf-8"), "Poruke: Anhang kommt nicht unverändert zurück")

        # Antwort von ApexStack erscheint von selbst
        answer = f"Hvala, stiglo je! Pogledaj nacrt: https://pregled.test-doo.example/novo {stamp}"
        reply("test", answer)
        self.wait_js(f"[...document.querySelectorAll('[data-chat-list] [data-from=apexstack]')].some(e => e.innerText.includes('Hvala, stiglo je!') && e.innerText.includes('{stamp}'))", timeout=12, what="Antwort von ApexStack erscheint (Abholen alle 5 s)")
        incoming = page.locator('[data-chat-list] [data-from="apexstack"]', has_text=f"Hvala, stiglo je!").filter(has_text=stamp).last
        self.check("Leo" in incoming.inner_text(), "Poruke: Name „Leo“ an der Antwort fehlt")
        link = incoming.locator("a[href^='https://pregled.test-doo.example']")
        self.check(link.count() == 1 and link.get_attribute("rel") == "noopener noreferrer" and link.get_attribute("target") == "_blank", "Poruke: Link in der Nachricht fehlt oder ist nicht abgesichert")
        self.wait_js("fetch('/api/chat/unread').then(r => r.json()).then(j => j.unread === 0)", timeout=12, what="neue Antwort als gelesen gemeldet")
        self.shot("poruke-antwort", full=False)

        # Text bleibt Text: Markup wird nicht ausgeführt und nicht als HTML eingefügt
        self.send(f'<img src=x onerror="document.title=\'gehackt\'"> <b>fett</b> {stamp}')
        self.wait_js(f"document.querySelector('[data-chat-list]').innerText.includes('<b>fett</b> {stamp}')", what="Markup erscheint als Text")
        self.check(page.locator("[data-chat-list] img").count() == 0 and page.locator("[data-chat-list] b").count() == 0 and "gehackt" not in page.title(), "Poruke: Markup aus einer Nachricht wurde als HTML übernommen")

        # Senden scheitert (Verbindung weg) → Nachricht bleibt mit Hinweis stehen → erneut senden
        self.expect_failed = True
        page.route("**/api/chat/messages", lambda route: route.abort() if route.request.method == "POST" else route.continue_())
        lost = f"Ova poruka prvo ne prolazi. {stamp}"
        self.send(lost)
        self.wait_js("document.querySelectorAll('[data-pending=failed]').length === 1", what="gescheiterte Nachricht wird gezeigt")
        self.shot("poruke-nicht-gesendet", full=False)
        page.unroute("**/api/chat/messages")
        self.expect_failed = False
        page.locator("[data-pending=failed] button").first.click()
        self.wait_js(f"document.querySelectorAll('[data-pending]').length === 0 && document.querySelector('[data-chat-list]').innerText.includes({json.dumps(lost)})", what="erneut senden")
        page.wait_for_timeout(500)
        self.check(self.message_count(lost) == 1, "Poruke: nach „erneut senden“ steht die Nachricht nicht genau einmal da")

        # … und verwerfen: der Text liegt wieder im Eingabefeld
        self.expect_failed = True
        page.route("**/api/chat/messages", lambda route: route.abort() if route.request.method == "POST" else route.continue_())
        dropped = f"Ovu poruku brišem. {stamp}"
        self.send(dropped)
        self.wait_js("document.querySelectorAll('[data-pending=failed]').length === 1", what="zweite gescheiterte Nachricht")
        page.unroute("**/api/chat/messages")
        self.expect_failed = False
        page.locator("[data-pending=failed] button").nth(1).click()
        page.wait_for_timeout(300)
        self.check(page.locator("[data-pending]").count() == 0 and box.input_value() == dropped, "Poruke: Verwerfen legt den Text nicht zurück ins Eingabefeld")
        box.fill("")

        # Eingabe bleibt über der unteren Leiste; nichts steht über
        if self.mobile:
            boxes = page.evaluate(
                """() => { const f = document.querySelector('main form').getBoundingClientRect(); const t = document.querySelector('.panel-tabbar').getBoundingClientRect();
                     return { formBottom: f.bottom, formTop: f.top, tabTop: t.top, height: window.innerHeight, scroll: document.documentElement.scrollHeight - window.innerHeight }; }"""
            )
            self.check(boxes["formBottom"] <= boxes["tabTop"] + 0.5 and boxes["formTop"] > 0, f"Poruke (Handy): Eingabe liegt nicht über der unteren Leiste ({boxes})")
            self.check(boxes["scroll"] <= 1, f"Poruke (Handy): die Seite lässt sich neben dem Chat scrollen ({boxes['scroll']}px)")
        self.overflow("Poruke")

    def chat_older(self):
        """Viele Nachrichten: ältere nachladen, Stelle bleibt stehen, neue Nachricht beim Lesen weiter oben."""
        page = self.page
        reply("test", "--count", "70", f"Starija poruka {MARK}")
        self.goto("/poruke")
        self.check(page.locator("[data-load-older]").count() == 1, "Poruke: Knopf „ältere laden“ fehlt bei mehr als 50 Nachrichten")
        first_visible = page.evaluate("document.querySelector('[data-chat-list]').scrollTop")
        self.check(abs(first_visible) < 2, "Poruke: Liste beginnt nicht unten")
        before = page.locator("[data-chat-list] [data-message-id]").count()
        # nach oben blättern und ältere laden – das Gelesene bleibt an seiner Stelle
        page.evaluate("document.querySelector('[data-chat-list]').scrollTo(0, -1e7)")
        page.wait_for_timeout(300)
        anchor = page.evaluate("(() => { const el = document.querySelector('[data-chat-list] [data-message-id]'); return [el.dataset.messageId, el.getBoundingClientRect().top]; })()")
        page.locator("[data-load-older]").click()
        self.wait_js(f"document.querySelectorAll('[data-chat-list] [data-message-id]').length > {before}", what="ältere Nachrichten erscheinen")
        page.wait_for_timeout(300)
        after = page.locator("[data-chat-list] [data-message-id]").count()
        moved = page.evaluate(f"document.querySelector('[data-chat-list] [data-message-id=\"{anchor[0]}\"]').getBoundingClientRect().top")
        self.check(abs(moved - anchor[1]) < 3, f"Poruke: beim Nachladen springt die Liste ({anchor[1]:.0f} → {moved:.0f})")
        ids = page.locator("[data-chat-list] [data-message-id]").evaluate_all("els => els.map(e => e.dataset.messageId)")
        self.check(ids == sorted(set(ids), key=int), "Poruke: nach dem Nachladen stimmt die Reihenfolge nicht oder es gibt Doppelte")
        self.check(after > before, "Poruke: es kamen keine älteren Nachrichten dazu")
        self.shot("poruke-aeltere", full=False)
        # kommt jetzt eine Antwort, bleibt die Stelle stehen und ein Knopf führt nach unten
        reply("test", f"Stigla je nova dok čitaš starije. {MARK}")
        self.wait_js("document.querySelectorAll('[data-jump-to-new]').length === 1", timeout=12, what="Knopf „neue Nachrichten“")
        still = page.evaluate(f"document.querySelector('[data-chat-list] [data-message-id=\"{anchor[0]}\"]').getBoundingClientRect().top")
        self.check(abs(still - moved) < 3, f"Poruke: eine neue Nachricht verschiebt das Gelesene ({moved:.0f} → {still:.0f})")
        self.shot("poruke-neu-unten", full=False)
        page.locator("[data-jump-to-new]").click()
        self.wait_js("Math.abs(document.querySelector('[data-chat-list]').scrollTop) < 4 && document.querySelectorAll('[data-jump-to-new]').length === 0", what="nach unten gesprungen")
        self.wait_js("fetch('/api/chat/unread').then(r => r.json()).then(j => j.unread === 0)", timeout=12, what="nach dem Sprung als gelesen gemeldet")
        # bis zum Anfang nachladen
        for _ in range(12):
            if page.locator("[data-load-older]").count() == 0:
                break
            count = page.locator("[data-chat-list] [data-message-id]").count()
            page.locator("[data-load-older]").click()
            self.wait_js(f"document.querySelectorAll('[data-chat-list] [data-message-id]').length > {count} || document.querySelectorAll('[data-load-older]').length === 0", what="weitere ältere Nachrichten")
        self.check(page.locator("[data-load-older]").count() == 0, "Poruke: Anfang des Gesprächs wird nicht erreicht")
        self.check(page.locator('[data-chat-list] [data-message-id="1001"]').count() == 1, "Poruke: älteste Nachricht fehlt nach dem Nachladen")

    def chat_pause(self):
        """Abholen ruht, solange das Fenster nicht sichtbar ist, und läuft danach sofort weiter."""
        page = self.page
        self.goto("/poruke")
        calls = []
        page.on("request", lambda r: calls.append(time.time()) if "/api/chat/updates" in r.url else None)
        page.wait_for_timeout(6500)
        self.check(len(calls) >= 1, "Poruke: bei offenem Chat wird nicht abgeholt")
        page.evaluate("""() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); }""")
        page.wait_for_timeout(600)
        calls.clear()
        page.wait_for_timeout(11500)
        self.check(len(calls) == 0, f"Poruke: {len(calls)} Abrufe, obwohl das Fenster nicht sichtbar ist")
        page.evaluate("""() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); }""")
        page.wait_for_timeout(1200)
        self.check(len(calls) >= 1, "Poruke: nach dem Sichtbarwerden wird nicht sofort abgeholt")
        gaps = []
        page.wait_for_timeout(11000)
        for i in range(1, len(calls)):
            gaps.append(calls[i] - calls[i - 1])
        self.check(all(gap > 4.0 for gap in gaps), f"Poruke: es wird häufiger als alle 5 s abgeholt ({[round(g, 1) for g in gaps]})")

    def badge_minute(self):
        """Die Marke in der Navigation aktualisiert sich von selbst (etwa alle 60 s) – ohne Seitenwechsel."""
        page = self.page
        self.goto("/fajlovi")
        self.check(page.locator("[data-unread-badge]").count() == 0, "Marke: schon vor der neuen Nachricht da")
        reply("test", f"Poruka za oznaku. {MARK}")
        started = time.time()
        ok = self.wait_js("document.querySelectorAll('[data-unread-badge]').length > 0", timeout=75, what="Ungelesen-Marke nach etwa 60 s")
        if ok:
            self.check(time.time() - started > 20, "Marke: kam verdächtig schnell (es wird zu oft gefragt?)")
            self.shot("marke-nach-einer-minute", full=False)

    def keyboard_inset(self, browser, device):
        """Tastatur am Handy (nachgestellt): Der Chat endet an der Oberkante der Tastatur."""
        context = browser.new_context(**device, storage_state=self.page.context.storage_state())
        context.add_init_script(
            """(() => { const real = window.visualViewport; if (!real) return; const fake = new EventTarget();
                 Object.assign(fake, { height: real.height, width: real.width, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1 });
                 Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
                 window.__tastatur = (px) => { fake.height = window.innerHeight - px; fake.dispatchEvent(new Event('resize')); }; })()"""
        )
        page = context.new_page()
        self.watch(page)
        page.goto(self.base + "/poruke", wait_until="networkidle")
        page.locator("main textarea").focus()
        page.evaluate("window.__tastatur(300)")
        page.wait_for_timeout(400)
        boxes = page.evaluate(
            """() => { const f = document.querySelector('main form').getBoundingClientRect(); const l = document.querySelector('[data-chat-list]').getBoundingClientRect();
                 return { formBottom: f.bottom, formTop: f.top, listHeight: l.height, visible: window.visualViewport.height }; }"""
        )
        self.check(boxes["formBottom"] <= boxes["visible"] and boxes["formTop"] > 56, f"Poruke (Tastatur): Eingabe liegt nicht über der Tastatur ({boxes})")
        self.check(boxes["listHeight"] >= 60, f"Poruke (Tastatur): von den Nachrichten bleibt nichts zu sehen ({boxes})")
        self.step += 1
        file = f"{self.name}-{self.step:02d}-poruke-tastatur.png"
        self.shooting = True
        page.screenshot(path=os.path.join(self.out, file), clip={"x": 0, "y": 0, "width": page.viewport_size["width"], "height": boxes["visible"]})
        self.shooting = False
        self.shot_until = time.time() + 1.5
        self.shots.append(file)
        page.evaluate("window.__tastatur(0)")
        page.wait_for_timeout(300)
        back = page.evaluate("document.querySelector('[data-chat-root]').style.height")
        self.check(back == "", "Poruke (Tastatur): Höhe bleibt nach dem Schließen der Tastatur verstellt")
        # Seite ordentlich verlassen (wie ein Besucher), bevor das Fenster zugeht – sonst bricht das Werkzeug
        # einen gerade laufenden Abruf hart ab, und WebKit meldet das als Fehler
        page.goto("about:blank")
        context.close()

    # ---- Fajlovi ------------------------------------------------------------------------------
    def files_section(self):
        page = self.page
        self.goto("/fajlovi")
        self.shot("fajlovi")
        before = page.locator("li[data-file-id]").count()
        selects = page.locator("main select")
        selects.nth(0).select_option(PROJECT_WEB)
        selects.nth(1).select_option("design")
        self.expect_failed = True  # 415 für die Datei, deren Inhalt nicht zur Endung passt
        page.set_input_files("input[data-file-input]", [self.files[n] for n in ["fotografija-lokala.png", "program.exe", "preveliki-katalog.pdf", "lazna-slika.png", "tekst-za-pocetnu.txt"]])
        self.wait_js("document.querySelectorAll('main [data-upload-status=done]').length === 2 && document.querySelectorAll('main [data-upload-status=failed]').length === 3", timeout=25, what="Hochladen: zwei angekommen, drei abgelehnt")
        self.expect_failed = False
        rows = page.locator("main [data-upload-status]").evaluate_all("els => els.map(e => [e.dataset.uploadStatus, e.innerText])")
        reasons = {row[1].split("\n")[0]: row[1] for row in rows if row[0] == "failed"}
        self.check(len(set(reasons.values())) == 3 and all(len(text.split("\n")) >= 2 for text in reasons.values()), f"Fajlovi: abgelehnte Dateien ohne eigenen, verständlichen Grund ({list(reasons)})")
        self.check("25 MB" in reasons.get("preveliki-katalog.pdf", ""), "Fajlovi: zu große Datei nennt die Grenze nicht")
        self.wait_js(f"document.querySelectorAll('li[data-file-id]').length === {before + 2}", what="Liste zeigt die neuen Dateien")
        newest = page.locator("li[data-file-id]").first.inner_text()
        self.check("tekst-za-pocetnu.txt" in newest or "fotografija-lokala.png" in newest, "Fajlovi: neue Datei steht nicht oben")
        self.shot("fajlovi-hochgeladen")

        # herunterladen – Inhalt unverändert
        row = page.locator("li[data-file-id]", has_text="tekst-za-pocetnu.txt").first
        name, data = self.download(row.locator("a[download]"))
        self.check(name == "tekst-za-pocetnu.txt" and data.decode("utf-8").startswith("Dobro došli!"), "Fajlovi: Download liefert nicht die hochgeladene Datei")

        # Filter nach Projekt
        total = page.locator("li[data-file-id]").count()
        page.locator(f'main nav a[href="/fajlovi?projekat={PROJECT_WEB}"]').click()
        self.wait_js("location.search.includes('projekat=') && document.querySelector('main nav a[aria-current=true]')?.getAttribute('href')?.includes('projekat=')", what="Filter gesetzt")
        filtered = page.locator("li[data-file-id]").count()
        self.check(0 < filtered <= total, f"Fajlovi: Filter zeigt {filtered} von {total}")
        self.check(page.locator("main select").nth(0).input_value() == PROJECT_WEB, "Fajlovi: Hochladen übernimmt das gefilterte Projekt nicht")
        # ein fremdes Projekt in der Adresse zeigt einfach alle – nie fremde Dateien
        self.goto("/fajlovi?projekat=a0000000-0000-4000-8000-000000000021")
        self.check(page.locator("li[data-file-id]").count() == total and "zeitplan.pdf" not in page.content(), "Fajlovi: fremdes Projekt in der Adresse verändert die Liste")
        self.goto("/fajlovi")

        # große Datei: Fortschritt ist zu sehen
        page.set_input_files("input[data-file-input]", [self.files["katalog-24mb.pdf"]])
        seen = self.wait_js("document.querySelectorAll('main [data-upload-status=uploading] progress').length === 1 || [...document.querySelectorAll('main [data-upload-status=done]')].some(e => e.innerText.includes('katalog-24mb'))", timeout=10, what="Fortschritt beim Hochladen")
        if seen and page.locator("main [data-upload-status=uploading]").count() == 1:
            self.shot("fajlovi-fortschritt", full=False)
        self.wait_js("[...document.querySelectorAll('main [data-upload-status=done]')].some(e => e.innerText.includes('katalog-24mb'))", timeout=60, what="24-MB-Datei kommt an")
        self.wait_js("[...document.querySelectorAll('li[data-file-id]')].some(e => e.innerText.includes('katalog-24mb'))", timeout=15, what="24-MB-Datei erscheint in der Liste")
        self.overflow("Fajlovi")

        # ablegen per Ziehen (nachgestellt): die Fläche nimmt Dateien an
        dropped = page.evaluate(
            """() => { try { const dt = new DataTransfer(); dt.items.add(new File(['ime\\n'], 'prevuceno.txt', { type: 'text/plain' }));
                 const zone = document.querySelector('[data-dropzone]');
                 for (const type of ['dragenter', 'dragover', 'drop']) zone.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
                 return true; } catch (e) { return String(e); } }"""
        )
        if dropped is True:
            self.wait_js("[...document.querySelectorAll('main [data-upload-status=done]')].some(e => e.innerText.includes('prevuceno.txt'))", timeout=15, what="abgelegte Datei wird hochgeladen")
            self.wait_js("[...document.querySelectorAll('li[data-file-id]')].some(e => e.innerText.includes('prevuceno.txt'))", timeout=15, what="abgelegte Datei erscheint in der Liste")
        else:
            print(f"   (Ablegen ließ sich in diesem Browser nicht nachstellen: {dropped})")
        # die Liste lädt nach dem Hochladen neu – abwarten, bevor es weitergeht
        page.wait_for_timeout(400)
        page.wait_for_load_state("networkidle")

    # ---- Ponude i računi ----------------------------------------------------------------------
    def billing(self):
        page = self.page
        self.goto("/")
        self.reopen()
        self.goto("/ponude-i-racuni")
        offer = page.locator(f'li[data-offer="{OFFER}"]')
        self.check(offer.get_attribute("data-status") == "sent", "Ponude: Angebot ist nicht offen")
        amount = offer.locator("p.text-site-stat").inner_text()
        expected = {"me": "968,00\u00a0€", "de": "968,00\u00a0€", "en": "€968.00"}[self.lang]
        self.check(amount == expected, f"Ponude: Betrag „{amount}“ statt „{expected}“")
        self.shot("ponude")

        # PDF von Angebot und Rechnung
        name, data = self.download(offer.locator("a[download]"))
        self.check(name.endswith(".pdf") and data[:5] == b"%PDF-", "Ponude: Angebot kommt nicht als PDF")
        name, data = self.download(page.locator('li[data-invoice="2026-0042"] a[download]'))
        self.check(name.endswith(".pdf") and data[:5] == b"%PDF-" and b"2026-0042" in data, "Računi: Rechnung kommt nicht als PDF")
        statuses = page.locator("li[data-invoice]").evaluate_all("els => els.map(e => e.dataset.status)")
        self.check(statuses == ["open", "paid"], f"Računi: Stände {statuses}")

        # schon beantwortet (409): Während die Rückfrage offen ist, wird das Angebot woanders angenommen
        offer.locator("[data-accept-offer]").click()
        dialog = page.locator("dialog[open]")
        self.check(dialog.count() == 1, "Ponude: Rückfrage erscheint nicht")
        elsewhere = self.api(f"/api/offers/{OFFER}/accept", "POST")
        self.check(elsewhere["status"] == 200, f"Angebot ließ sich nicht annehmen ({elsewhere})")
        self.expect_failed = True
        dialog.locator("[data-confirm-accept]").click()
        self.wait_js("document.querySelectorAll('[data-notice=info]').length === 1", what="Hinweis „schon beantwortet“")
        self.expect_failed = False
        self.wait_js(f"document.querySelector('li[data-offer=\"{OFFER}\"]').dataset.status === 'accepted'", what="Liste nach 409 neu geladen")
        self.check(page.locator("dialog[open]").count() == 0 and page.locator("[data-accept-offer]").count() == 0, "Ponude: nach 409 ist der Knopf noch da")
        self.check(page.evaluate("document.activeElement?.hasAttribute('data-notice')"), "Ponude: Fokus liegt nach der Antwort nicht auf der Meldung")
        self.shot("ponude-schon-beantwortet")

        # annehmen
        self.reopen()
        self.goto("/ponude-i-racuni")
        offer = page.locator(f'li[data-offer="{OFFER}"]')
        opener = offer.locator("[data-accept-offer]")
        opener.click()
        dialog = page.locator("dialog[open]")
        self.check(expected.replace("\u00a0", " ") in dialog.inner_text().replace("\u00a0", " ") and OFFER in dialog.inner_text(), "Ponude: Rückfrage nennt Nummer und Betrag nicht")
        self.shot("ponude-rueckfrage", full=False)
        if not self.mobile:
            # Escape schließt, der Fokus kehrt zum Knopf zurück
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)
            self.check(page.locator("dialog[open]").count() == 0 and page.evaluate("document.activeElement?.hasAttribute('data-accept-offer')"), "Ponude: Escape schließt nicht oder der Fokus geht verloren")
            opener.click()
        page.locator("dialog[open] [data-confirm-accept]").dblclick()  # doppelter Klick nimmt nur einmal an
        self.wait_js("document.querySelectorAll('[data-notice=success]').length === 1", what="Erfolgsmeldung nach dem Annehmen")
        self.wait_js(f"document.querySelector('li[data-offer=\"{OFFER}\"]').dataset.status === 'accepted'", what="Angebot angenommen")
        text = page.locator(f'li[data-offer="{OFFER}"]').inner_text()
        self.check("Ana Test" in text, "Ponude: wer angenommen hat, steht nicht da")
        self.check(len(self.console) == 0 or True, "")
        self.shot("ponude-angenommen")
        self.overflow("Ponude i računi")

    # ---- Odobrenja ----------------------------------------------------------------------------
    def approvals(self):
        page = self.page
        self.goto("/")
        self.reopen()
        self.goto("/odobrenja")
        card = page.locator(f'li[data-approval="{APPROVAL}"]')
        self.check(card.get_attribute("data-status") == "pending", "Odobrenja: Freigabe ist nicht offen")
        preview = card.locator("a[target=_blank]")
        self.check(preview.get_attribute("href") == "https://pregled.test-doo.example/" and preview.get_attribute("rel") == "noopener noreferrer", "Odobrenja: Vorschau-Link fehlt oder ist nicht abgesichert")
        name, data = self.download(card.locator("a[download]").first)
        self.check(name == "tekstovi-v2.pdf" and data[:5] == b"%PDF-", "Odobrenja: Entwurf lässt sich nicht herunterladen")
        self.shot("odobrenja")

        # Änderungen wünschen: Kommentar ist Pflicht
        card.locator("[data-changes]").click()
        dialog = page.locator("dialog[open]")
        self.check(page.evaluate("document.activeElement?.tagName") == "TEXTAREA", "Odobrenja: Fokus liegt nicht im Kommentarfeld")
        dialog.locator("[data-confirm-respond]").click()
        page.wait_for_timeout(200)
        self.check(dialog.locator("textarea").get_attribute("aria-invalid") == "true" and dialog.locator("[role=alert]").first.inner_text().strip() != "", "Odobrenja: fehlender Kommentar wird nicht gemeldet")
        self.shot("odobrenja-kommentar-fehlt", full=False)
        comment = "Naslov je predug.\nMolim kraću verziju."
        dialog.locator("textarea").fill(comment)
        self.check(dialog.locator("textarea").get_attribute("maxlength") == "2000", "Odobrenja: Kommentar ist nicht auf 2000 Zeichen begrenzt")
        dialog.locator("[data-confirm-respond]").click()
        self.wait_js("document.querySelectorAll('[data-notice=success]').length === 1", what="Meldung nach „Änderungen wünschen“")
        self.wait_js(f"document.querySelector('li[data-approval=\"{APPROVAL}\"]').dataset.status === 'changes_requested'", what="Freigabe beantwortet")
        done = page.locator(f'li[data-approval="{APPROVAL}"]').inner_text()
        self.check("Naslov je predug." in done and "Molim kraću verziju." in done and "Ana Test" in done, "Odobrenja: Kommentar, Name oder Datum fehlen bei der erledigten Freigabe")
        self.check(page.locator("[data-approve]").count() == 0, "Odobrenja: beantwortete Freigabe hat noch Knöpfe")
        self.shot("odobrenja-aenderungen")

        # schon beantwortet (409)
        self.reopen()
        self.goto("/odobrenja")
        page.locator("[data-approve]").click()
        self.check(page.locator("dialog[open]").count() == 1, "Odobrenja: Rückfrage erscheint nicht")
        elsewhere = self.api(f"/api/approvals/{APPROVAL}/respond", "POST", {"decision": "approve"})
        self.check(elsewhere["status"] == 200, f"Freigabe ließ sich nicht erteilen ({elsewhere})")
        self.expect_failed = True
        page.locator("dialog[open] [data-confirm-respond]").click()
        self.wait_js("document.querySelectorAll('[data-notice=info]').length === 1", what="Hinweis „schon beantwortet“")
        self.expect_failed = False

        # freigeben
        self.reopen()
        self.goto("/odobrenja")
        page.locator("[data-approve]").click()
        self.shot("odobrenja-rueckfrage", full=False)
        page.locator("dialog[open] [data-confirm-respond]").click()
        self.wait_js("document.querySelectorAll('[data-notice=success]').length === 1", what="Meldung nach dem Freigeben")
        self.wait_js(f"document.querySelector('li[data-approval=\"{APPROVAL}\"]').dataset.status === 'approved'", what="Freigabe erteilt")
        self.shot("odobrenja-freigegeben")
        self.overflow("Odobrenja")

    # ---- Podešavanja --------------------------------------------------------------------------
    def settings(self, browser, device, email):
        page = self.page
        self.goto("/podesavanja")
        text = page.locator("main").inner_text()
        self.check("Ana Test" in text and email in text and "Test d.o.o." in text, "Podešavanja: Name, E-Mail oder Kunde fehlen")
        self.check(page.locator('main input[name="name"], main input[name="email"]').count() == 0, "Podešavanja: Name oder E-Mail lassen sich bearbeiten")
        self.shot("podesavanja")

        # E-Mail-Mitteilungen aus und wieder an
        switch = page.locator("[data-notifications-switch]")
        self.check(switch.get_attribute("aria-checked") == "true", "Podešavanja: Mitteilungen sind anfangs nicht an")
        switch.click()
        self.wait_js("document.querySelector('[data-notifications-switch]').getAttribute('aria-checked') === 'false' && document.querySelector('[data-notifications-switch]').closest('form').querySelector('[role=status]').innerText.trim() !== ''", what="Mitteilungen aus")
        me = self.api("/api/me")
        self.goto("/podesavanja")
        self.check(page.locator("[data-notifications-switch]").get_attribute("aria-checked") == "false", "Podešavanja: „aus“ ist nach dem Neuladen nicht gespeichert")
        page.locator("[data-notifications-switch]").click()
        self.wait_js("document.querySelector('[data-notifications-switch]').getAttribute('aria-checked') === 'true'", what="Mitteilungen wieder an")
        self.check(me["status"] == 200, "Podešavanja: /api/me antwortet nicht")

        # zweite Sitzung (anderes Gerät)
        other = browser.new_context(**device)
        other_page = other.new_page()
        other_page.goto(self.base + "/prijava", wait_until="networkidle")
        other_page.fill('input[name="email"]', email)
        other_page.fill('input[name="password"]', PASSWORD)
        other_page.get_by_role("button", name=LOGIN_BUTTON).click()
        other_page.wait_for_url(self.base + "/", timeout=20000)

        # Passwort ändern: erst falsch, dann richtig
        form = page.locator("main form", has=page.locator('input[name="current"]'))
        form.locator('input[name="current"]').fill("falsches-passwort-1")
        form.locator('input[name="password"]').fill(NEW_PASSWORD)
        form.locator('input[name="passwordRepeat"]').fill(NEW_PASSWORD)
        form.locator("button[type=submit]").click()
        self.wait_js("document.querySelector('main input[name=current]')?.getAttribute('aria-invalid') === 'true'", what="falsches aktuelles Passwort wird gemeldet")
        self.check(page.evaluate("document.activeElement?.getAttribute('name')") == "current", "Podešavanja: Fokus springt nicht zum Feld mit dem Fehler")
        self.shot("podesavanja-passwort-falsch", full=False)
        form = page.locator("main form", has=page.locator('input[name="current"]'))
        form.locator('input[name="current"]').fill(PASSWORD)
        form.locator('input[name="password"]').fill("kurz")
        form.locator('input[name="passwordRepeat"]').fill("anders")
        form.locator("button[type=submit]").click()
        self.wait_js("document.querySelectorAll('main input[aria-invalid=true]').length === 2", what="zu kurzes Passwort und abweichende Wiederholung werden gemeldet")
        form = page.locator("main form", has=page.locator('input[name="current"]'))
        form.locator('input[name="current"]').fill(PASSWORD)
        form.locator('input[name="password"]').fill(NEW_PASSWORD)
        form.locator('input[name="passwordRepeat"]').fill(NEW_PASSWORD)
        form.locator("button[type=submit]").click()
        self.wait_js("document.querySelectorAll('[data-password-changed]').length === 1", what="Passwort geändert")
        self.check(page.evaluate("document.activeElement?.hasAttribute('data-password-changed')"), "Podešavanja: Fokus liegt nach dem Ändern nicht auf der Meldung")
        self.shot("podesavanja-passwort-geaendert", full=False)
        # diese Sitzung bleibt, die andere ist beendet
        self.goto("/podesavanja")
        self.check("/podesavanja" in page.url, "Podešavanja: die eigene Sitzung endet beim Ändern des Passworts")
        other_page.goto(self.base + "/poruke", wait_until="networkidle")
        self.check("/prijava" in other_page.url, "Podešavanja: die andere Sitzung läuft nach dem Ändern des Passworts weiter")
        # anmelden mit dem neuen Passwort geht, mit dem alten nicht
        other_page.fill('input[name="email"]', email)
        other_page.fill('input[name="password"]', PASSWORD)
        other_page.get_by_role("button", name=LOGIN_BUTTON).click()
        other_page.wait_for_selector("[data-form-alert]", timeout=15000)  # Meldung abwarten – erst dann ist das Formular wieder frei
        self.check("/prijava" in other_page.url, "Podešavanja: das alte Passwort gilt noch")
        other_page.fill('input[name="email"]', email)
        other_page.fill('input[name="password"]', NEW_PASSWORD)
        other_page.get_by_role("button", name=LOGIN_BUTTON).click()
        other_page.wait_for_url(self.base + "/", timeout=20000)

        self.overflow("Podešavanja")

        # überall abmelden: beide Sitzungen enden
        page.locator("[data-logout-everywhere]").click()
        page.wait_for_url(re.compile(r"/prijava"), timeout=20000)
        self.shot("ueberall-abgemeldet", full=False)
        other_page.goto(self.base + "/podesavanja", wait_until="networkidle")
        self.check("/prijava" in other_page.url, "Podešavanja: „überall abmelden“ lässt die andere Sitzung bestehen")
        other.close()
        # wieder anmelden (für die folgenden Schritte)
        page.fill('input[name="email"]', email)
        page.fill('input[name="password"]', NEW_PASSWORD)
        page.get_by_role("button", name=LOGIN_BUTTON).click()
        page.wait_for_url(self.base + "/", timeout=20000)

    # ---- Tastatur -----------------------------------------------------------------------------
    def keyboard(self):
        """Chat ganz ohne Maus: Datei-Knopf, Eingabe, Senden – mit sichtbarem Fokus."""
        page = self.page
        self.goto("/poruke")
        page.locator("[data-chat-list]").focus()
        self.check(page.evaluate("getComputedStyle(document.activeElement).outlineStyle !== 'none'"), "Tastatur: Nachrichtenliste ohne sichtbaren Fokus")
        seen = []
        for _ in range(8):
            self.tab()
            info = page.evaluate("(() => { const el = document.activeElement; const s = getComputedStyle(el); return [el.tagName, el.getAttribute('aria-label') || el.getAttribute('type') || '', s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2]; })()")
            seen.append(info)
            if info[0] == "TEXTAREA":
                break
        self.check(any(tag == "TEXTAREA" for tag, _, _ in seen), f"Tastatur: Eingabefeld nicht erreichbar ({seen})")
        self.check(all(ring for _, _, ring in seen), f"Tastatur: Fokus nicht überall sichtbar ({seen})")
        stamp = secrets.token_hex(3)
        page.keyboard.type(f"Poslato samo tastaturom {MARK} {stamp}")
        self.shot("tastatur-fokus", full=False)
        page.keyboard.press("Enter")
        self.wait_js(f"document.querySelector('[data-chat-list]').innerText.includes('Poslato samo tastaturom {MARK} {stamp}')", what="Senden per Tastatur")
        self.tab()
        self.check(page.evaluate("document.activeElement?.getAttribute('type')") == "submit", "Tastatur: Senden-Knopf folgt nicht auf das Eingabefeld")

    def reduced_motion(self, browser, device):
        context = browser.new_context(**device, reduced_motion="reduce", storage_state=self.page.context.storage_state())
        page = context.new_page()
        self.watch(page)
        page.goto(self.base + "/ponude-i-racuni", wait_until="networkidle")
        durations = page.evaluate(
            """() => { const el = document.querySelector('main a[download]'); const s = getComputedStyle(el); return [s.transitionDuration, s.animationDuration]; }"""
        )
        self.check(all(float(d.replace("ms", "e-3").replace("s", "")) <= 0.001 for d in durations[0].split(", ")), f"Bewegung reduzieren: Übergänge laufen weiter ({durations})")
        page.goto("about:blank")
        context.close()


def run_one(playwright, engine, profile, lang, args, files, summary):
    name = f"{engine}-{profile}-{lang}"
    print(f"\n== {name} ==")
    browser = getattr(playwright, engine).launch()
    mobile = profile == "iphone"
    if mobile:
        device = dict(playwright.devices["iPhone 15"])
        device.pop("default_browser_type", None)
    else:
        device = {"viewport": {"width": 1440, "height": 900}}
    context = browser.new_context(**device, accept_downloads=True)
    page = context.new_page()
    run = Run(page, args.out, name, args.base, mobile, lang, files)
    email = f"mitmachen+{secrets.token_hex(4)}@test.example"
    try:
        reset_decisions()
        run.register(email)
        run.set_language(lang)
        run.chat(email)
        if lang == "me":
            run.chat_older()
            run.chat_pause()
            if mobile:
                run.keyboard_inset(browser, device)
            else:
                run.keyboard()
        if args.lange and name == args.lange:
            run.badge_minute()
        run.files_section()
        run.billing()
        run.approvals()
        run.settings(browser, device, email)
        if lang == "me":
            run.reduced_motion(browser, device)
        run.check(len(run.console) == 0, f"Konsole: {run.console[:6]}")
    except Exception as err:  # noqa: BLE001
        run.problems.append(f"abgebrochen: {err}")
        print(f"   ✗ abgebrochen: {err}")
        try:
            run.shot("abbruch", full=False)
        except Exception:  # noqa: BLE001
            pass
    finally:
        summary[name] = {"probleme": run.problems, "konsole": run.console, "werkzeug": run.tool_noise, "fotos": len(run.shots)}
        context.close()
        browser.close()
        tidy_chat()
        tidy_files()
    print(f"   {len(run.shots)} Bildschirmfotos, {len(run.problems)} Auffälligkeiten")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=".data/screenshots/mitmachen")
    parser.add_argument("--base", default="http://localhost:3020")
    parser.add_argument("--browser", default="beide", choices=["webkit", "chromium", "beide"])
    parser.add_argument("--profile", default="beide", choices=["desktop", "iphone", "beide"])
    parser.add_argument("--lang", default="alle", choices=["me", "en", "de", "alle"])
    parser.add_argument("--lange", default="", help="Name des Laufs, in dem die 60 s der Ungelesen-Marke abgewartet werden, z. B. chromium-desktop-me")
    args = parser.parse_args()
    args.out = os.path.join(ROOT, args.out) if not os.path.isabs(args.out) else args.out
    os.makedirs(args.out, exist_ok=True)

    engines = ["webkit", "chromium"] if args.browser == "beide" else [args.browser]
    profiles = ["desktop", "iphone"] if args.profile == "beide" else [args.profile]
    langs = ["me", "en", "de"] if args.lang == "alle" else [args.lang]
    summary = {}
    folder = tempfile.mkdtemp(prefix="apex-mitmachen-")
    files = make_files(folder)
    try:
        with sync_playwright() as playwright:
            for engine in engines:
                for profile in profiles:
                    for lang in langs:
                        run_one(playwright, engine, profile, lang, args, files, summary)
    finally:
        reset_decisions()
        tidy_chat()

    with open(os.path.join(args.out, "bericht.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)
    problems = sum(len(v["probleme"]) for v in summary.values())
    print(f"\n{len(summary)} Läufe, {problems} Auffälligkeiten. Bericht: {os.path.join(args.out, 'bericht.json')}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
