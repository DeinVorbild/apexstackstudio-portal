"""
Durchlauf im Browser (Playwright, Python): der ganze Weg eines Kunden, in WebKit und Chromium,
am Bildschirm (1440×900) und mit iPhone-Profil.

  Einladungslink → Registrierung → Startseite → Sprache wechseln → Bereiche → Abmelden → Anmelden
  → falsches Passwort (Meldung, Sperre) → Passwort vergessen (Mail in .data/outbox) → neues
  Passwort → Anmelden; dazu: ungültiger Einladungslink, benutzter Reset-Link, 404, Tastatur,
  „Bewegung reduzieren“, Breiten 320/393/768/1024/1440 ohne seitliches Überstehen, Konsole.

Voraussetzung: Der Server läuft im Beispielmodus (npm run dev  oder  npm run build && npm run start).

Aufruf (aus dem Projektordner):
  <python mit playwright> -I tests/browser/durchlauf.py --out .data/screenshots [--base http://localhost:3020]
                             [--browser webkit|chromium|beide] [--profile desktop|iphone|beide]

Ergebnis: Bildschirmfotos und bericht.json im Ausgabeordner; Rückgabewert 1, wenn etwas nicht stimmt.
"""
import argparse
import glob
import json
import os
import re
import sqlite3
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WIDTHS = [320, 393, 768, 1024, 1440]
PASSWORD = "probna-lozinka-2026"
NEW_PASSWORD = "nova-probna-lozinka-2026"


def sh(*args):
    return subprocess.run(args, cwd=ROOT, capture_output=True, text=True, check=True).stdout


def invite(customer, email, expired=False):
    args = ["npm", "run", "--silent", "mock:invite", "--", "--customer", customer, "--email", email]
    if expired:
        args.append("--expired")
    out = sh(*args)
    match = re.search(r"(https?://\S+/registracija\?t=[A-Za-z0-9_-]+)", out)
    if not match:
        raise RuntimeError("kein Einladungslink in der Ausgabe")
    return match.group(1)


def clear_attempts():
    """Fehlversuche früherer Läufe entfernen, damit die Bremse je Adresse den Lauf nicht stört."""
    db = os.path.join(ROOT, os.environ.get("PORTAL_DB_PATH", ".data/portal.db"))
    if not os.path.exists(db):
        return
    con = sqlite3.connect(db, timeout=10)
    try:
        con.execute("DELETE FROM login_attempts")
        con.commit()
    finally:
        con.close()


def newest_reset_link(since):
    files = [f for f in glob.glob(os.path.join(ROOT, ".data/outbox/*.eml")) if os.path.getmtime(f) >= since - 1]
    if not files:
        raise RuntimeError("keine Mail im Postausgang")
    text = open(max(files, key=os.path.getmtime), encoding="utf-8").read()
    match = re.search(r"(https?://\S+/lozinka/nova\?t=[A-Za-z0-9_-]{43})", text)
    if not match:
        raise RuntimeError("kein Link in der Mail")
    return match.group(1), text


class Run:
    def __init__(self, page, out, name, base, mobile):
        self.webkit = name.startswith("webkit")
        self.page = page
        self.out = out
        self.name = name
        self.base = base
        self.mobile = mobile
        self.problems = []
        self.console = []
        self.shots = []
        self.step = 0
        self.expect_404 = False
        self.shooting = False
        self.tool_noise = 0
        page.on("console", self.on_console)
        page.on("pageerror", lambda e: self.console.append(f"pageerror: {e}"))
        page.on("requestfailed", self.on_failed)

    def on_console(self, message):
        if message.type not in ("error", "warning"):
            return
        text = message.text
        # Der Browser meldet jede Seite mit Status 404 in der Konsole – bei absichtlich
        # aufgerufenen „gibt es nicht“-Seiten ist das richtig so.
        if self.expect_404 and "status of 404" in text:
            return
        if "Download the React DevTools" in text:
            return
        # Playwright legt in WebKit für jedes Bildschirmfoto kurz ein eigenes Stylesheet in die Seite.
        # Die strenge CSP des Panels weist es ab – das ist richtig und kommt nicht von der Seite.
        # Gezählt wird trotzdem: Solche Meldungen dürfen NUR während eines Bildschirmfotos auftreten.
        if "Refused to apply a stylesheet" in text:
            if self.shooting:
                self.tool_noise += 1
                return
        self.console.append(f"{message.type}: {text}")

    def on_failed(self, request):
        failure = request.failure or ""
        # abgebrochene Abrufe beim Seitenwechsel sind kein Fehler
        if "cancel" in failure.lower() or "abort" in failure.lower() or "NS_BINDING" in failure:
            return
        self.console.append(f"requestfailed: {request.url} {failure}")

    def check(self, ok, text):
        if not ok:
            self.problems.append(text)
            print(f"   ✗ {text}")

    def capture(self, file, full_page=False):
        self.shooting = True
        try:
            self.page.screenshot(path=os.path.join(self.out, file), full_page=full_page)
            self.page.wait_for_timeout(200)  # Meldungen des Browsers kommen leicht verzögert
        finally:
            self.shooting = False
        self.shots.append(file)

    def shot(self, label, full=True):
        """Bildschirmfoto. Am Handy das Sichtfenster (klebende Leisten stehen dann richtig), bei langen Seiten zusätzlich weiter unten."""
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

    def wait_js(self, expression, timeout=15):
        """Wartet, bis ein Ausdruck in der Seite wahr wird. Abgefragt wird von außen – in der Seite selbst
        darf wegen der strengen Content-Security-Policy nichts aus Text ausgeführt werden."""
        deadline = time.time() + timeout
        while time.time() < deadline:
            try:
                if self.page.evaluate(expression):
                    return
            except Exception:  # noqa: BLE001 – Seite lädt gerade neu
                pass
            self.page.wait_for_timeout(100)
        raise TimeoutError(f"Bedingung nicht erfüllt: {expression}")

    def tab(self):
        """Weiter zum nächsten bedienbaren Element. Safari springt mit Tab nur zu Feldern – mit Wahltaste+Tab zu allem."""
        self.page.keyboard.press("Alt+Tab" if self.webkit else "Tab")

    def open_invitation(self, link):
        """Einladungslink öffnen. Greift die Bremse des Panels (wenige Prüfungen pro Minute), kurz warten und neu laden."""
        for _ in range(5):
            self.goto(link)
            if self.page.locator('main a[href^="/registracija?t="]').count() == 0:
                return
            self.page.wait_for_timeout(15000)
        self.check(False, "Einladung lässt sich wegen der Bremse nicht prüfen")

    def overflow(self, label):
        """Nichts steht seitlich über – bei allen fünf Breiten."""
        original = self.page.viewport_size
        widths = [original["width"]] if self.mobile else WIDTHS
        for width in widths:
            if not self.mobile:
                self.page.set_viewport_size({"width": width, "height": 900})
                self.page.wait_for_timeout(120)
            extra = self.page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            self.check(extra == 0, f"{label}: steht bei {width}px um {extra}px seitlich über")
        if not self.mobile:
            self.page.set_viewport_size(original)
            self.page.wait_for_timeout(120)

    def goto(self, path, expect_404=False):
        url = path if path.startswith("http") else self.base + path
        self.expect_404 = expect_404
        response = self.page.goto(url, wait_until="networkidle")
        if expect_404:
            self.check(response is not None and response.status == 404, f"{path}: Status 404 erwartet")
            self.page.wait_for_timeout(150)
        self.expect_404 = False

    def submit(self):
        self.page.locator("main form button[type=submit]").first.click()

    def path(self):
        return re.sub(r"^https?://[^/]+", "", self.page.url)


def walkthrough(run, email):
    page = run.page

    # ---- ungültige und abgelaufene Einladung ------------------------------------------------
    run.open_invitation("/registracija?t=" + "x" * 43)
    run.check(page.locator("form input[name=password]").count() == 0, "ungültige Einladung zeigt ein Formular")
    run.check(page.locator("h1").inner_text().strip() != "", "ungültige Einladung ohne Überschrift")
    run.shot("einladung-ungueltig")
    run.overflow("Einladung ungültig")
    run.open_invitation(invite("test", "abgelaufen-" + email, expired=True))
    run.check(page.locator("form input[name=password]").count() == 0, "abgelaufene Einladung zeigt ein Formular")
    run.goto("/registracija")
    run.check(page.locator("form input[name=password]").count() == 0, "Registrierung ohne Token zeigt ein Formular")

    # ---- Registrierung ----------------------------------------------------------------------
    link = invite("test", email)
    run.open_invitation(link)
    run.check(page.locator("input[name=email]").input_value() == email, "E-Mail der Einladung wird nicht angezeigt")
    run.check(page.locator("input[name=email]").get_attribute("readonly") is not None, "E-Mail ist änderbar")
    run.check("Test d.o.o." in page.locator("main").inner_text(), "Kundenname fehlt auf der Registrierungsseite")
    run.check(page.locator("html").get_attribute("lang") == "sr-Latn-ME", "Registrierung nicht in der Sprache des Kunden")
    run.shot("registrierung")
    run.overflow("Registrierung")

    # leer absenden → Meldungen an den Feldern, Fokus im ersten Feld mit Fehler
    page.locator("input[name=name]").fill("")
    run.submit()
    page.wait_for_selector('[aria-invalid="true"]')
    invalid = page.locator('[aria-invalid="true"]')
    run.check(invalid.count() >= 2, "leeres Formular: Fehler stehen nicht an den Feldern")
    described = invalid.first.get_attribute("aria-describedby") or ""
    run.check("error" in described, "Fehlermeldung hängt nicht am Feld (aria-describedby)")
    run.check(page.evaluate("document.activeElement?.getAttribute('aria-invalid')") == "true", "Fokus springt nicht zum ersten Feld mit Fehler")
    run.shot("registrierung-fehler")
    run.overflow("Registrierung mit Fehlern")

    # zu kurz und ungleich
    page.locator("input[name=name]").fill("Ana Test")
    page.locator("input[name=password]").fill("kurz")
    page.locator("input[name=passwordRepeat]").fill("anders")
    run.submit()
    page.wait_for_selector('input[name=password][aria-invalid="true"]')
    run.check(page.locator('input[name=passwordRepeat][aria-invalid="true"]').count() == 1, "ungleiche Passwörter nicht gemeldet")
    run.check(page.locator("input[name=name]").input_value() == "Ana Test", "Name geht nach einem Fehler verloren")

    # Passwort anzeigen/verbergen
    toggle = page.locator("input[name=password] + button, input[name=password] ~ button").first
    toggle.click()
    run.check(page.locator("input[name=password]").get_attribute("type") == "text", "Passwort anzeigen geht nicht")
    toggle.click()
    run.check(page.locator("input[name=password]").get_attribute("type") == "password", "Passwort verbergen geht nicht")

    page.locator("input[name=password]").fill(PASSWORD)
    page.locator("input[name=passwordRepeat]").fill(PASSWORD)
    run.submit()
    page.wait_for_url(run.base + "/")
    page.wait_for_load_state("networkidle")

    # ---- Startseite -------------------------------------------------------------------------
    text = page.locator("main").inner_text()
    run.check("Ana" in text, "Begrüßung ohne Namen")
    page.wait_for_timeout(200)
    run.check(page.evaluate("window.scrollY") == 0, "Startseite beginnt nach der Registrierung nicht oben")
    run.check("Web-sajt" in text and "Mobilna aplikacija" in text, "Projekte fehlen auf der Startseite")
    run.check("Test d.o.o." in page.locator("body").inner_text(), "Kundenname fehlt")
    run.check(page.locator("main h1").count() == 1, "Startseite braucht genau eine Hauptüberschrift")
    run.shot("start")
    run.overflow("Startseite")
    if run.mobile:
        run.check(page.locator("nav.panel-tabbar").is_visible(), "untere Leiste fehlt am Handy")
        run.check(not page.locator("aside nav").is_visible(), "seitliche Navigation am Handy sichtbar")
    else:
        run.check(page.locator("aside nav").is_visible(), "seitliche Navigation fehlt am Bildschirm")
        run.check(not page.locator("nav.panel-tabbar").is_visible(), "untere Leiste am Bildschirm sichtbar")
        run.check(page.locator("aside nav a").count() == 10, "Navigation zeigt nicht alle zehn Bereiche")
    run.check(page.locator('[aria-current="page"]').count() >= 1, "aktiver Bereich nicht markiert")

    # Einladung ist verbraucht
    run.open_invitation(link)
    run.check(page.locator("form input[name=password]").count() == 0, "eingelöste Einladung zeigt wieder ein Formular")
    run.goto("/")

    # ---- Benutzer-Menü und Sprache ----------------------------------------------------------
    menu = page.locator("header details summary")
    menu.click()
    page.wait_for_selector("header details[open] .site-popover")
    run.check(email in page.locator("header .site-popover").inner_text(), "Benutzer-Menü zeigt die E-Mail nicht")
    run.shot("benutzermenue", full=False)
    page.locator('header .site-popover button[value="de"]').click()
    run.wait_js("document.documentElement.lang === 'de-DE'")
    page.wait_for_load_state("networkidle")
    run.check("Guten Tag" in page.locator("main").inner_text(), "Sprachwechsel auf Deutsch wirkt nicht")
    run.check(run.path() == "/", "Sprachwechsel verlässt die Seite")
    run.shot("start-de")
    run.overflow("Startseite deutsch")
    page.locator("header details summary").click()
    page.locator('header .site-popover button[value="en"]').click()
    run.wait_js("document.documentElement.lang === 'en-GB'")
    page.wait_for_load_state("networkidle")
    run.check("Hello" in page.locator("main").inner_text(), "Sprachwechsel auf Englisch wirkt nicht")
    run.overflow("Startseite englisch")
    page.locator("header details summary").click()
    page.locator('header .site-popover button[value="me"]').click()
    run.wait_js("document.documentElement.lang === 'sr-Latn-ME'")
    page.wait_for_load_state("networkidle")

    # ---- Bereiche (Platzhalter) -------------------------------------------------------------
    if run.mobile:
        page.locator("nav.panel-tabbar button").click()
        page.wait_for_selector("dialog[open]")
        run.shot("handy-vise", full=False)
        page.locator('dialog[open] a[href="/posjete"]').click()
    else:
        page.locator('aside nav a[href="/posjete"]').click()
    page.wait_for_url(run.base + "/posjete")
    page.wait_for_load_state("networkidle")
    run.check(page.locator("main h1").inner_text().strip() == "Posjete", "Platzhalterseite ohne Namen des Bereichs")
    run.check(page.locator("dialog[open]").count() == 0, "Blatt „Više“ bleibt nach dem Wechsel offen")
    run.shot("platzhalter")
    run.overflow("Platzhalter")
    for path in ["/dostupnost", "/poruke", "/fajlovi", "/ponude-i-racuni", "/odobrenja", "/izvjestaji", "/domeni", "/podesavanja"]:
        run.goto(path)
        run.check(page.locator("main h1").count() == 1, f"{path}: Seite ohne Überschrift")
    run.goto("/")
    page.locator("main ul li a.site-card-link").first.click()
    page.wait_for_url(re.compile(r"/projekti/"))
    page.wait_for_load_state("networkidle")
    run.check(page.locator("main h1").inner_text().strip() == "Web-sajt", "Projektseite zeigt den Projektnamen nicht")
    run.shot("projekt")
    run.overflow("Projektseite")
    run.goto("/projekti/a0000000-0000-4000-8000-000000000021", expect_404=True)
    run.check(page.locator("main h1").inner_text().strip() == "Stranica ne postoji", "fremdes Projekt wird angezeigt")
    run.check("zweiter-test" not in page.locator("body").inner_text(), "fremdes Projekt wird angezeigt")
    run.check(page.locator("aside nav, nav.panel-tabbar").count() >= 1, "404 im Panel ohne Navigation")
    run.shot("nicht-gefunden")
    run.overflow("404")

    # ---- Abmelden ---------------------------------------------------------------------------
    run.goto("/")
    page.locator("header details summary").click()
    page.locator("header .site-popover form button:not([name])").last.click()
    page.wait_for_url(re.compile(r"/prijava"))
    page.wait_for_load_state("networkidle")
    run.check(page.locator('main [role="status"]').count() == 1, "Hinweis „abgemeldet“ fehlt")
    run.shot("prijava-abgemeldet")
    run.overflow("Anmeldung")
    run.goto("/")
    run.check(run.path().startswith("/prijava"), "Startseite ohne Anmeldung erreichbar")

    # ---- Anmelden ---------------------------------------------------------------------------
    page.locator("input[name=email]").fill(email)
    page.locator("input[name=password]").fill(PASSWORD)
    run.submit()
    page.wait_for_url(run.base + "/")
    page.wait_for_load_state("networkidle")
    run.goto("/prijava")
    run.check(run.path() == "/", "angemeldet: Anmeldeseite leitet nicht zur Startseite")
    page.locator("header details summary").click()
    page.locator("header .site-popover form button:not([name])").last.click()
    page.wait_for_url(re.compile(r"/prijava"))

    # ---- falsches Passwort, Sperre ----------------------------------------------------------
    for attempt in range(1, 6):
        page.locator("input[name=email]").fill(email)
        page.locator("input[name=password]").fill("pogresna-lozinka")
        run.submit()
        run.wait_js(f"!!document.querySelector('main [role=alert]') && window.__seen !== {attempt}")
        page.evaluate(f"window.__seen = {attempt}")
        page.wait_for_timeout(350)
        if attempt == 1:
            run.check(page.locator("input[name=email]").input_value() == email, "E-Mail geht nach falschem Passwort verloren")
            run.check(page.locator("input[name=password]").input_value() == "", "Passwort bleibt nach Fehler stehen")
            first = page.locator('main [role="alert"]').inner_text()
            run.shot("prijava-falsch")
            run.overflow("Anmeldung mit Fehler")
    locked = page.locator('main [role="alert"]').inner_text()
    run.check(locked != first, "nach fünf Fehlversuchen keine Sperr-Meldung")
    run.check("15" in locked, "Sperr-Meldung nennt die Wartezeit nicht")
    run.shot("prijava-gesperrt")
    # auch das richtige Passwort hilft jetzt nicht
    page.locator("input[name=email]").fill(email)
    page.locator("input[name=password]").fill(PASSWORD)
    run.submit()
    page.wait_for_timeout(900)
    run.check(run.path().startswith("/prijava"), "gesperrtes Konto lässt sich anmelden")

    # ---- Passwort vergessen -----------------------------------------------------------------
    page.locator('a[href="/lozinka/zaboravljena"]').click()
    page.wait_for_url(run.base + "/lozinka/zaboravljena")
    page.wait_for_load_state("networkidle")
    run.shot("vergessen")
    run.overflow("Passwort vergessen")
    run.submit()
    page.wait_for_selector('[aria-invalid="true"]')
    since = time.time()
    page.locator("input[name=email]").fill(email)
    run.submit()
    page.wait_for_selector('main [role="status"]')
    run.shot("vergessen-gesendet")
    run.overflow("Passwort vergessen gesendet")
    reset_link, mail = newest_reset_link(since)
    run.check("ApexStackStudio" in mail and "\nLeo" in mail.replace("\r", ""), "Mail ohne Absender/Unterschrift")
    run.check(f"To: <{email}>" in mail, "Mail geht an die falsche Adresse")

    # ---- neues Passwort ---------------------------------------------------------------------
    run.goto(reset_link)
    run.check(page.locator("input[name=password]").count() == 1, "Seite „Neues Passwort“ ohne Formular")
    run.shot("neues-passwort")
    run.overflow("Neues Passwort")
    page.locator("input[name=password]").fill(NEW_PASSWORD)
    page.locator("input[name=passwordRepeat]").fill(NEW_PASSWORD + "x")
    run.submit()
    page.wait_for_selector('input[name=passwordRepeat][aria-invalid="true"]')
    page.locator("input[name=password]").fill(NEW_PASSWORD)
    page.locator("input[name=passwordRepeat]").fill(NEW_PASSWORD)
    run.submit()
    page.wait_for_url(re.compile(r"/prijava\?stanje=lozinka"))
    page.wait_for_load_state("networkidle")
    run.check(page.locator('main [role="status"]').count() == 1, "Hinweis „Passwort geändert“ fehlt")
    run.shot("prijava-passwort-geaendert")

    # altes Passwort gilt nicht mehr, neues schon (die Sperre ist mit dem Zurücksetzen aufgehoben)
    page.locator("input[name=email]").fill(email)
    page.locator("input[name=password]").fill(PASSWORD)
    run.submit()
    page.wait_for_selector('main [role="alert"]')
    page.locator("input[name=email]").fill(email)
    page.locator("input[name=password]").fill(NEW_PASSWORD)
    run.submit()
    page.wait_for_url(run.base + "/")
    page.wait_for_load_state("networkidle")
    run.check("Ana" in page.locator("main").inner_text(), "Anmeldung mit neuem Passwort führt nicht zur Startseite")

    # benutzter Link gilt nicht mehr
    run.goto(reset_link)
    run.check(page.locator("input[name=password]").count() == 0, "benutzter Reset-Link zeigt wieder ein Formular")
    run.shot("link-ungueltig")
    run.overflow("Reset-Link ungültig")
    run.goto("/gibt-es-nicht", expect_404=True)
    run.shot("404")


def keyboard(run, email, password):
    """Alles mit der Tastatur: Sprunglink, Formular, Menü, Abmelden. Fokus ist immer sichtbar."""
    page = run.page
    focus_ring = "(() => { const e = document.activeElement; const s = getComputedStyle(e); return e && e !== document.body && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; })()"

    run.goto("/")
    if run.path() == "/":  # noch angemeldet aus dem Durchlauf → erst abmelden
        page.locator("header details summary").click()
        page.locator("header .site-popover form button:not([name])").last.click()
        page.wait_for_url(re.compile(r"/prijava"))
    run.goto("/prijava")
    run.tab()
    run.check(page.evaluate("document.activeElement?.classList.contains('site-skip')"), "erster Tab landet nicht auf dem Sprunglink")
    run.check(page.evaluate(focus_ring), "Sprunglink ohne sichtbaren Fokus")
    run.shot("tastatur-sprunglink", full=False)
    seen = []
    for _ in range(12):
        run.tab()
        tag = page.evaluate("(() => { const e = document.activeElement; return e ? (e.getAttribute('name') || e.tagName.toLowerCase() + ':' + (e.getAttribute('href') || e.getAttribute('type') || '')) : '' })()")
        seen.append(tag)
        run.check(page.evaluate(focus_ring), f"kein sichtbarer Fokus auf {tag}")
        if tag == "email":
            page.keyboard.type(email)
        if tag == "password":
            page.keyboard.type(password)
            run.shot("tastatur-fokus", full=False)
            page.keyboard.press("Enter")
            break
    run.check("email" in seen and "password" in seen, f"Felder mit Tab nicht erreichbar ({seen})")
    page.wait_for_url(run.base + "/")
    page.wait_for_load_state("networkidle")

    # Benutzer-Menü: Enter öffnet, Escape schließt und gibt den Fokus zurück
    page.locator("header details summary").focus()
    run.check(page.evaluate(focus_ring), "Benutzer-Menü ohne sichtbaren Fokus")
    page.keyboard.press("Enter")
    page.wait_for_selector("header details[open]")
    run.tab()
    run.check(page.evaluate("!!document.activeElement.closest('.site-popover')"), "Tab führt nicht in das geöffnete Menü")
    run.check(page.evaluate(focus_ring), "Eintrag im Menü ohne sichtbaren Fokus")
    page.keyboard.press("Escape")
    run.check(page.locator("header details[open]").count() == 0, "Escape schließt das Menü nicht")
    run.check(page.evaluate("document.activeElement?.tagName") == "SUMMARY", "Fokus kehrt nach Escape nicht zum Knopf zurück")

    if run.mobile:
        page.locator("nav.panel-tabbar button").focus()
        page.keyboard.press("Enter")
        page.wait_for_selector("dialog[open]")
        run.check(page.evaluate("!!document.activeElement.closest('dialog')"), "Fokus liegt nicht im Blatt „Više“")
        page.keyboard.press("Escape")
        run.check(page.locator("dialog[open]").count() == 0, "Escape schließt das Blatt „Više“ nicht")

    # abmelden nur mit Tasten
    page.locator("header details summary").focus()
    page.keyboard.press("Enter")
    page.wait_for_selector("header details[open]")
    for _ in range(8):
        run.tab()
        if page.evaluate("(() => { const e = document.activeElement; return e.tagName === 'BUTTON' && !e.getAttribute('name') && !!e.closest('.site-popover'); })()"):
            break
    page.keyboard.press("Enter")
    page.wait_for_url(re.compile(r"/prijava"))


def reduced_motion(run, email, password):
    """Mit „Bewegung reduzieren“ läuft nichts mehr nach, und alles bleibt bedienbar."""
    page = run.page
    run.goto("/prijava")
    page.locator("input[name=email]").fill(email)
    page.locator("input[name=password]").fill(password)
    run.submit()
    page.wait_for_url(run.base + "/")
    page.wait_for_load_state("networkidle")
    page.locator("header details summary").click()
    page.wait_for_selector("header details[open] .site-popover")
    duration = page.evaluate("getComputedStyle(document.querySelector('.site-popover')).animationDuration")
    run.check(float(duration.replace("ms", "e-3").replace("s", "")) < 0.01, f"Menü bewegt sich trotz reduzierter Bewegung ({duration})")
    moving = page.evaluate(
        "[...document.querySelectorAll('*')].filter(e => { const s = getComputedStyle(e); return parseFloat(s.transitionDuration) > 0.01 || (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.01); }).length"
    )
    run.check(moving == 0, f"{moving} Elemente bewegen sich trotz reduzierter Bewegung")
    run.shot("reduzierte-bewegung", full=False)
    page.locator("header .site-popover form button:not([name])").last.click()
    page.wait_for_url(re.compile(r"/prijava"))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://localhost:3020")
    parser.add_argument("--out", default=os.path.join(ROOT, ".data", "screenshots"))
    parser.add_argument("--browser", default="beide")
    parser.add_argument("--profile", default="beide")
    args = parser.parse_args()
    os.makedirs(args.out, exist_ok=True)

    browsers = ["webkit", "chromium"] if args.browser == "beide" else [args.browser]
    profiles = ["desktop", "iphone"] if args.profile == "beide" else [args.profile]
    report = []
    stamp = int(time.time())

    with sync_playwright() as p:
        for browser_name in browsers:
            browser = getattr(p, browser_name).launch()
            for profile in profiles:
                name = f"{browser_name}-{profile}"
                print(f"→ {name}")
                clear_attempts()
                if profile == "iphone":
                    options = dict(p.devices["iPhone 15"])
                    options.pop("default_browser_type", None)
                else:
                    options = {"viewport": {"width": 1440, "height": 900}}
                email = f"ana-{browser_name}-{profile}-{stamp}@test-doo.example"

                context = browser.new_context(**options)
                run = Run(context.new_page(), args.out, name, args.base, profile == "iphone")
                error = None
                try:
                    walkthrough(run, email)
                    keyboard(run, email, NEW_PASSWORD)
                except Exception as exc:  # noqa: BLE001
                    error = f"{type(exc).__name__}: {exc}"
                    run.problems.append(f"Abbruch bei {run.path()}: {error.splitlines()[0]}")
                    try:
                        run.shot("abbruch")
                    except Exception:  # noqa: BLE001
                        pass
                context.close()

                calm = browser.new_context(**options, reduced_motion="reduce")
                run2 = Run(calm.new_page(), args.out, name + "-ruhig", args.base, profile == "iphone")
                if error is None:
                    try:
                        reduced_motion(run2, email, NEW_PASSWORD)
                    except Exception as exc:  # noqa: BLE001
                        run2.problems.append(f"Abbruch (reduzierte Bewegung): {type(exc).__name__}: {str(exc).splitlines()[0]}")
                calm.close()

                # Meldungen des Browsers: Bei absichtlich falschen Eingaben gibt es keine – alles hier zählt.
                console = run.console + run2.console
                entry = {
                    "lauf": name,
                    "probleme": run.problems + run2.problems,
                    "konsole": console,
                    # abgewiesene Stylesheets von Playwright selbst (nur WebKit, nur während eines Bildschirmfotos)
                    "werkzeug": run.tool_noise + run2.tool_noise,
                    "bilder": run.shots + run2.shots,
                }
                report.append(entry)
                print(f"   {len(entry['bilder'])} Bilder, {len(entry['probleme'])} Probleme, {len(console)} Konsolenmeldungen")
            browser.close()

    with open(os.path.join(args.out, "bericht.json"), "w", encoding="utf-8") as handle:
        json.dump(report, handle, ensure_ascii=False, indent=2)
    bad = sum(len(r["probleme"]) + len(r["konsole"]) for r in report)
    print("alles in Ordnung" if bad == 0 else f"{bad} Auffälligkeiten – siehe bericht.json")
    return 0 if bad == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
