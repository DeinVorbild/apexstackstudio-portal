"""
Durchlauf der lesenden Bereiche im Browser (Playwright, Python): Pregled, Projekat, Posjete,
Dostupnost, Domeni i održavanje, Izvještaji – in WebKit und Chromium, am Bildschirm (1440×900) und
mit iPhone-Profil.

  je Seite und Sprache (me, en, de): Status, genau eine Hauptüberschrift, Konsole, kein seitliches
  Überstehen bei 320/393/768/1024/1440, nichts abgeschnitten · Umschalter (Zeitraum, Website, Monat)
  mit Maus und Tastatur · Diagramm mit Pfeiltasten · PDF herunterladen · „Bewegung reduzieren“ ·
  ohne JavaScript · keine Inline-Styles · Rechtetrennung (zweiter Kunde) · strenge Adressen (404).

Voraussetzung: Der Server läuft im Beispielmodus (npm run dev). Der dritte Beispielkunde („dritter“:
zwei Websites, 14 Monatsberichte) wird mitgeprüft, wenn der Server ihn kennt – nach Änderungen an den
Beispieldaten also erst nach einem Neustart des Servers.

Aufruf (aus dem Projektordner):
  <python mit playwright> -I tests/browser/lesen.py --out .data/screenshots/lesen [--base http://localhost:3020]
                             [--browser webkit|chromium|beide] [--profile desktop|iphone|beide]

Ergebnis: Bildschirmfotos und bericht-lesen.json im Ausgabeordner; Rückgabewert 1, wenn etwas nicht stimmt.
"""
import argparse
import json
import os
import re
import secrets
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

# Absenden über den Namen des Knopfs – der Sprachumschalter ist auch ein Submit-Knopf
REGISTER_BUTTON = re.compile(r"^(Otvori nalog|Open account|Konto eröffnen)$")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WIDTHS = [320, 393, 768, 1024, 1440]
PASSWORD = "lesen-probna-lozinka-2026"
LOCALE = {"me": "sr-Latn-ME", "en": "en-GB", "de": "de-DE"}
WEB = "a0000000-0000-4000-8000-000000000001"
APP = "a0000000-0000-4000-8000-000000000002"
SITE = "50000000000040008000000000000001"
PAGES = ["/", f"/projekti/{WEB}", f"/projekti/{APP}", "/posjete", "/posjete?dana=180", "/dostupnost", "/dostupnost?dana=90", "/domeni", "/izvjestaji"]
# Kunde „zweiter“ darf davon nichts sehen
MARKS_TEST = ["Test d.o.o.", "K-9001", "test-doo.example", "Web-sajt", "Mobilna aplikacija"]


def invite(customer, email):
    out = subprocess.run(
        ["npm", "run", "--silent", "mock:invite", "--", "--customer", customer, "--email", email],
        cwd=ROOT, capture_output=True, text=True, check=True,
    ).stdout
    match = re.search(r"(https?://\S+/registracija\?t=[A-Za-z0-9_-]+)", out)
    if not match:
        raise RuntimeError("kein Einladungslink in der Ausgabe")
    return match.group(1)



def rebase(link, base):
    """Der Einladungslink trägt die Adresse aus .env.local – für einen anderen Server (z. B. den gebauten) umschreiben."""
    return base + link[link.index("/registracija"):]


class Run:
    def __init__(self, browser, options, out, name, base, mobile):
        self.browser = browser
        self.options = options
        self.out = out
        self.name = name
        self.base = base
        self.mobile = mobile
        self.webkit = name.startswith("webkit")
        self.problems = []
        self.console = []
        self.shots = []
        self.shooting = False
        self.expect_status = None
        self.context = browser.new_context(**options)
        self.page = self.watch(self.context.new_page())

    def watch(self, page):
        page.on("console", self.on_console)
        page.on("pageerror", lambda e: self.console.append(f"pageerror: {e}"))
        return page

    def on_console(self, message):
        if message.type not in ("error", "warning"):
            return
        text = message.text
        if "Download the React DevTools" in text:
            return
        if self.expect_status and f"status of {self.expect_status}" in text:
            return
        # Playwright legt in WebKit für jedes Bildschirmfoto kurz ein eigenes Stylesheet in die Seite.
        if "Refused to apply a stylesheet" in text and self.shooting:
            return
        self.console.append(f"{message.type}: {text[:400]}")

    def check(self, ok, text):
        if not ok:
            self.problems.append(text)
            print(f"   ✗ {text}")

    def goto(self, path, status=200):
        self.expect_status = status if status != 200 else None
        response = self.page.goto(self.base + path, wait_until="networkidle")
        self.page.wait_for_timeout(250)
        self.check(response is not None and response.status == status, f"{path}: Status {response.status if response else '–'} statt {status}")
        self.expect_status = None

    def wait_js(self, expression, timeout=15):
        deadline = time.time() + timeout
        while time.time() < deadline:
            try:
                if self.page.evaluate(expression):
                    return True
            except Exception:  # noqa: BLE001 – Seite lädt gerade neu
                pass
            self.page.wait_for_timeout(100)
        self.check(False, f"Bedingung nicht erfüllt: {expression}")
        return False

    def tab(self, back=False):
        key = "Alt+Tab" if self.webkit else "Tab"
        self.page.keyboard.press(("Shift+" + key) if back else key)

    def shot(self, label):
        """Seite einmal durchrollen (Karten weiter unten laufen an), dann aufnehmen."""
        page = self.page
        total = page.evaluate("document.documentElement.scrollHeight")
        height = page.evaluate("window.innerHeight")
        y, part = 0, 0
        while y < total:
            page.evaluate(f"window.scrollTo(0, {y})")
            page.wait_for_timeout(350)
            if self.mobile:
                page.wait_for_timeout(700)
                part += 1
                self.capture(f"{self.name}-{label}-{part}.png", False)
            y += int(height * 0.85)
        page.evaluate("window.scrollTo(0, 0)")
        if not self.mobile:
            page.wait_for_timeout(1300)
            self.capture(f"{self.name}-{label}.png", True)

    def capture(self, file, full_page):
        self.shooting = True
        try:
            self.page.screenshot(path=os.path.join(self.out, file), full_page=full_page)
            self.page.wait_for_timeout(150)
        finally:
            self.shooting = False
        self.shots.append(file)

    def layout(self, label):
        """Nichts steht seitlich über, nichts ist abgeschnitten – bei allen fünf Breiten."""
        page = self.page
        original = page.viewport_size
        for width in ([original["width"]] if self.mobile else WIDTHS):
            if not self.mobile:
                page.set_viewport_size({"width": width, "height": 900})
                page.wait_for_timeout(120)
            extra = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            self.check(extra == 0, f"{label}: steht bei {width}px um {extra}px seitlich über")
            clipped = page.evaluate(
                """(() => { const out = []; for (const el of document.querySelectorAll('main h1, main h2, main h3, main p, main a, main span, main dd, main dt, main li, main th, main td')) {
                     const s = getComputedStyle(el);
                     if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && s.overflowX !== 'visible' && s.display !== 'inline' && !el.closest('.sr-only')) out.push((el.textContent || '').trim().slice(0, 40));
                   } return out.slice(0, 3); })()"""
            )
            self.check(not clipped, f"{label}: bei {width}px abgeschnitten: {clipped}")
        if not self.mobile:
            page.set_viewport_size(original)
            page.wait_for_timeout(120)

    def register(self, customer):
        """Konto über eine Einladung anlegen. False, wenn der Server den Beispielkunden (noch) nicht kennt."""
        email = f"lesen+{secrets.token_hex(4)}@test.example"
        page = self.page
        for _ in range(4):
            page.goto(rebase(invite(customer, email), self.base), wait_until="networkidle")
            if page.locator("input[name=passwordRepeat]").count() == 1:
                break
            if page.locator('main a[href^="/registracija?t="]').count() == 0:
                return False
            page.wait_for_timeout(15000)  # Bremse des Panels: wenige Prüfungen pro Minute
        else:
            return False
        page.locator("input[name=password]").fill(PASSWORD)
        page.locator("input[name=passwordRepeat]").fill(PASSWORD)
        page.get_by_role("button", name=REGISTER_BUTTON).click()
        page.wait_for_url(self.base + "/")
        page.wait_for_load_state("networkidle")
        return True

    def language(self, lang):
        page = self.page
        if page.evaluate("document.documentElement.lang") == LOCALE[lang]:
            return
        page.locator("header details summary").click()
        page.locator(f'header .site-popover button[value="{lang}"]').click()
        self.wait_js(f"document.documentElement.lang === '{LOCALE[lang]}'")
        page.wait_for_timeout(800)
        page.wait_for_load_state("networkidle")

    def second_context(self, **extra):
        """Zweites Fenster mit derselben Sitzung, aber anderen Einstellungen (ohne JavaScript, weniger Bewegung)."""
        context = self.browser.new_context(**{**self.options, **extra, "storage_state": self.context.storage_state()})
        return context, self.watch(context.new_page())


def pages_in_three_languages(run):
    page = run.page
    for lang in ["me", "en", "de"]:
        run.goto("/")
        run.language(lang)
        for path in PAGES:
            run.console.clear()
            run.goto(path)
            label = f"{lang} {path}"
            run.check(page.locator("main h1").count() == 1, f"{label}: nicht genau eine Hauptüberschrift")
            run.check(page.evaluate("document.documentElement.lang") == LOCALE[lang], f"{label}: falsche Sprache")
            text = page.locator("main").inner_text()
            run.check("undefined" not in text and "NaN" not in text and "[object" not in text, f"{label}: technischer Text auf der Seite")
            # fehlende Texte erscheinen bei next-intl als Schlüssel („overview.status.ok“)
            run.check(not re.search(r"\b(readCommon|overview|projectDetail|visitors|uptime|domains|reports|charts)\.[a-z]+[.\w]*", text), f"{label}: Text-Schlüssel statt Text")
            run.layout(label)
            run.check(not run.console, f"{label}: Konsole: {run.console[:2]}")
            if lang == "me" or path in ("/", "/posjete"):
                run.shot(f"{lang}-" + (re.sub(r"[^a-z0-9]+", "-", path).strip("-") or "start"))
    run.goto("/")
    run.language("me")


def overview(run):
    page = run.page
    run.goto("/")
    main = page.locator("main").inner_text()
    run.check("Test d.o.o." in main and "Web-sajt" in main and "Mobilna aplikacija" in main, "Pregled: Kunde oder Projekte fehlen")
    run.check(page.locator("main section[data-tone]").count() == 1, "Pregled: Ampel fehlt")
    waiting = [a.get_attribute("href") for a in page.locator("main #ceka ~ ul a").all()]
    run.check(waiting == ["/ponude-i-racuni", "/odobrenja", "/poruke"] or waiting == ["/ponude-i-racuni", "/odobrenja"], f"Pregled: „Čeka na tebe“ verlinkt {waiting}")
    for href in ["/posjete", "/dostupnost", "/ponude-i-racuni", "/domeni", f"/projekti/{WEB}", f"/projekti/{APP}"]:
        run.check(page.locator(f'main a[href="{href}"]').count() >= 1, f"Pregled: kein Link nach {href}")
    # eine Kachel führt in ihren Bereich
    page.locator('main a[href="/dostupnost"]').first.click()
    page.wait_for_url(run.base + "/dostupnost")
    page.wait_for_load_state("networkidle")
    run.check(page.locator("main h1").inner_text().strip() == "Dostupnost", "Kachel „Dostupnost“ führt nicht auf die Seite")
    # nach dem Seitenwechsel laufen die Karten an und kommen im Endzustand an: nichts bleibt hängen
    page.wait_for_timeout(1800)
    state = page.evaluate(
        """(() => {
             const inView = (el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; };
             const counts = [...document.querySelectorAll('main span.sr-only + span[aria-hidden]')].filter(inView);
             return { hold: [...document.querySelectorAll('main [data-phase="hold"]')].filter(inView).length,
                      wrong: counts.filter((el) => el.textContent !== el.previousElementSibling.textContent).length, counts: counts.length };
           })()"""
    )
    run.check(state["hold"] == 0 and state["wrong"] == 0 and state["counts"] > 0, f"nach dem Seitenwechsel bleibt etwas im Anfangszustand: {state}")


def switchers(run):
    """Zeitraum umschalten: Adresse, Auswahl und Diagramm ändern sich; die Seite wird nicht neu geladen."""
    page = run.page
    run.goto("/")
    run.goto("/posjete")
    page.evaluate("window.__lesen = 1")
    bars = "main svg g > rect"
    run.check(page.locator(bars).count() == 30, f"Posjete: 30 Tage zeigen {page.locator(bars).count()} Säulen")
    group = page.locator('main [role="group"][data-n="4"]')
    run.check(group.locator('a[aria-current="true"]').inner_text().strip().startswith("30"), "Posjete: 30 Tage nicht als Vorgabe gewählt")
    before = page.locator("main dl dd").first.inner_text()

    group.locator("a").nth(0).click()
    page.wait_for_url(run.base + "/posjete?dana=7")
    run.wait_js("document.querySelectorAll('main svg g > rect').length === 7")
    run.check(group.locator('a[aria-current="true"]').inner_text().strip().startswith("7"), "Posjete: 7 Tage nicht gewählt")
    run.check(page.evaluate("window.__lesen") == 1, "Umschalter lädt die ganze Seite neu")
    run.check(page.locator("main dl dd").first.inner_text() != before, "Posjete: Zahlen ändern sich beim Umschalten nicht")
    run.wait_js("!document.querySelector('main [aria-busy=\"true\"]')")
    run.shot("posjete-7")

    group.locator("a").nth(3).click()
    page.wait_for_url(run.base + "/posjete?dana=180")
    # lange Reihen sind eine Fläche statt Säulen
    run.wait_js("document.querySelectorAll('main svg g > rect').length === 0 && document.querySelectorAll('main svg path').length >= 3")
    run.check(page.evaluate("window.__lesen") == 1, "Umschalter lädt die ganze Seite neu")
    group.locator("a").nth(1).click()
    page.wait_for_url(run.base + "/posjete")
    run.wait_js("document.querySelectorAll('main svg g > rect').length === 30")
    # „Zurück“ führt zur vorigen Seite, nicht durch alle ausprobierten Zeiträume
    page.go_back()
    page.wait_for_load_state("networkidle")
    run.check(re.sub(r"^https?://[^/]+", "", page.url) == "/", f"Zurück führt nach {page.url}")

    run.goto("/dostupnost")
    days = "main [role=\"group\"][tabindex] > div > span"
    run.check(page.locator(days).count() == 30, "Dostupnost: nicht ein Balken je Tag (30)")
    page.locator('main [role="group"][data-n="3"] a').nth(2).click()
    page.wait_for_url(run.base + "/dostupnost?dana=90")
    run.wait_js("document.querySelectorAll('main [role=\"group\"][tabindex] > div > span').length === 90")
    page.locator('main [role="group"][data-n="3"] a').nth(0).click()
    page.wait_for_url(run.base + "/dostupnost?dana=7")
    run.wait_js("document.querySelectorAll('main [role=\"group\"][tabindex] > div > span').length === 7")

    run.goto(f"/projekti/{APP}")
    page.locator('main [role="group"][data-n="3"] a').nth(2).click()
    page.wait_for_url(run.base + f"/projekti/{APP}?dana=90")
    run.wait_js("!document.querySelector('main [aria-busy=\"true\"]')")
    run.check("90" in page.locator("main").inner_text(), "Projekat: 90 Tage kommen nicht an")


def keyboard(run):
    """Alles mit der Tastatur: Umschalter, Diagramm (Pfeiltasten), Tagesbalken, Kacheln, PDF."""
    page = run.page
    # sichtbarer Fokus: am Element selbst oder – bei Kacheln, die als Ganzes klickbar sind – an der Karte
    # sichtbarer Fokus am Element selbst oder – bei Karten mit Link über die ganze Fläche – an einem Vorfahren
    # (Klassennamen helfen dabei nicht: Im gebauten Server sind die Namen der CSS-Module gekürzt)
    ring = "(() => { let e = document.activeElement; for (let i = 0; e && i < 6; i++, e = e.parentElement) { const s = getComputedStyle(e); if (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) return true; } return false; })()"

    run.goto("/posjete")
    link = page.locator('main [role="group"][data-n="4"] a').nth(2)
    link.focus()
    run.check(page.evaluate(ring), "Umschalter ohne sichtbaren Fokus")
    page.keyboard.press("Enter")
    page.wait_for_url(run.base + "/posjete?dana=90")
    run.wait_js("!document.querySelector('main [aria-busy=\"true\"]')")
    run.check(page.evaluate("document.activeElement?.getAttribute('aria-current')") == "true", "Fokus bleibt nach dem Umschalten nicht auf der Wahl")

    run.goto("/posjete")
    chart = page.locator('main [role="group"][tabindex="0"]').first
    chart.focus()
    run.check(page.evaluate(ring), "Diagramm ohne sichtbaren Fokus")
    run.check((chart.get_attribute("aria-label") or "") != "", "Diagramm ohne Namen")
    page.keyboard.press("ArrowLeft")
    live = page.locator('main p[aria-live="polite"]').first
    run.wait_js("document.querySelector('main p[aria-live]').textContent.trim() !== ''")
    first = live.inner_text()
    page.keyboard.press("ArrowLeft")
    page.wait_for_timeout(150)
    run.check(live.inner_text() != first and live.inner_text().strip() != "", "Pfeiltaste wechselt den Tag im Diagramm nicht")
    run.check(page.locator("main [role=group][tabindex] > div[aria-hidden] b").count() == 1, "Wert unter dem Zeiger erscheint nicht")
    if not run.mobile:
        run.capture(f"{run.name}-tastatur-diagramm.png", False)
        run.shots.append(f"{run.name}-tastatur-diagramm.png")
    page.keyboard.press("Home")
    page.wait_for_timeout(120)
    home = live.inner_text()
    page.keyboard.press("End")
    page.wait_for_timeout(120)
    run.check(home != live.inner_text(), "Pos1/Ende springen nicht an den Rand")
    page.keyboard.press("Escape")
    page.wait_for_timeout(120)
    run.check(live.inner_text().strip() == "", "Escape räumt den Zeiger nicht weg")
    # die Zahlen stehen auch als Tabelle da
    run.check(page.locator("main .sr-only table tbody tr").count() >= 30, "Tabelle zum Diagramm fehlt")

    run.goto("/dostupnost")
    strip = page.locator('main [role="group"][tabindex="0"]').first
    strip.focus()
    page.keyboard.press("ArrowLeft")
    run.wait_js("document.querySelector('main p[aria-live]').textContent.includes('%')")
    run.check(page.locator("main .sr-only table tbody tr").count() == 30, "Tabelle zu den Tagesbalken fehlt")

    run.goto("/")
    seen = []
    for _ in range(40):
        run.tab()
        href = page.evaluate("document.activeElement?.getAttribute('href') || ''")
        if page.evaluate("!!document.activeElement?.closest('main')"):
            seen.append(href)
            run.check(page.evaluate(ring), f"kein sichtbarer Fokus auf {href}")
    for href in ["/dostupnost", "/posjete", f"/projekti/{WEB}", "/domeni"]:
        run.check(href in seen, f"Pregled: {href} mit Tab nicht erreichbar")


def pointer(run):
    """Zeiger im Diagramm: Maus bzw. Antippen zeigt den Wert des Tages."""
    page = run.page
    run.goto("/posjete")
    chart = page.locator('main [role="group"][tabindex="0"]').first
    chart.scroll_into_view_if_needed()
    box = chart.bounding_box()
    if run.mobile:
        page.touchscreen.tap(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.5)
    else:
        page.mouse.move(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.5)
    run.wait_js("!!document.querySelector('main [role=group][tabindex] > div[aria-hidden] b')")
    tip = page.locator("main [role=group][tabindex] > div[aria-hidden]").last
    inside = page.evaluate(
        "(() => { const t = [...document.querySelectorAll('main [role=group][tabindex] > div[aria-hidden]')].pop().getBoundingClientRect(); return t.left >= 0 && t.right <= document.documentElement.clientWidth; })()"
    )
    run.check(inside, "Wert unter dem Zeiger ragt aus dem Bild")
    run.check(re.search(r"\d", tip.inner_text()) is not None, "Wert unter dem Zeiger ohne Zahl")
    run.capture(f"{run.name}-zeiger.png", False)


def pdf(run):
    page = run.page
    run.goto("/izvjestaji")
    month = page.evaluate("(document.querySelector('main a[download]')?.getAttribute('href') || '').split('/')[3] || ''")
    run.check(re.fullmatch(r"\d{4}-\d{2}", month) is not None, f"Izvještaji: kein Monat im PDF-Link ({month})")
    button = page.locator("main a[download]").first
    run.check((button.get_attribute("href") or "").startswith(f"/api/reports/{month}/pdf?lang="), "PDF-Link zeigt nicht auf das Panel")
    for link in page.locator("main a[href]").all():
        href = link.get_attribute("href") or ""
        run.check(not re.search(r"127\.0\.0\.1|:4100|api/portal", href), f"Link zum Control Center: {href}")
    with page.expect_download() as info:
        button.click()
    download = info.value
    run.check(download.suggested_filename == f"izvjestaj-{month}.pdf", f"PDF heißt {download.suggested_filename}")
    target = os.path.join(run.out, f"{run.name}-{download.suggested_filename}")
    download.save_as(target)
    with open(target, "rb") as f:
        run.check(f.read(5) == b"%PDF-", "heruntergeladene Datei ist kein PDF")
    run.check(page.locator("main [role=alert]").inner_text().strip() == "", "PDF: Fehlermeldung trotz Erfolg")
    # mit der Tastatur
    button.focus()
    with page.expect_download() as info:
        page.keyboard.press("Enter")
    run.check(info.value.suggested_filename.endswith(".pdf"), "PDF mit der Tastatur geht nicht")
    # andere Sprache: echter Link
    other = page.locator('main a[download][href*="lang=de"], main a[download][href*="lang=en"]').first
    with page.expect_download() as info:
        other.click()
    run.check(info.value.suggested_filename.endswith(".pdf"), "PDF in anderer Sprache geht nicht")

    # die Adresse selbst: streng geprüft, nur mit Sitzung
    api = page.request
    ok = api.get(f"{run.base}/api/reports/{month}/pdf?lang=me")
    run.check(ok.status == 200 and ok.headers.get("content-type") == "application/pdf", "PDF-Adresse antwortet nicht mit einem PDF")
    run.check("attachment" in ok.headers.get("content-disposition", "") and "no-store" in ok.headers.get("cache-control", ""), "PDF ohne Anhang-/Cache-Kopfzeilen")
    for bad, status in [(f"/api/reports/{month}/pdf?lang=xx", 400), ("/api/reports/2026-13/pdf", 400), ("/api/reports/26-1/pdf", 400), ("/api/reports/1999-01/pdf?lang=me", 404), (f"/api/reports/{month}/pdf?customer=K-9002&lang=de", 200)]:
        reply = api.get(run.base + bad)
        run.check(reply.status == status, f"{bad}: Status {reply.status} statt {status}")
        if status != 200:
            run.check("pdf" not in reply.headers.get("content-type", ""), f"{bad}: liefert ein PDF")
    fresh = run.browser.new_context()
    run.check(fresh.request.get(f"{run.base}/api/reports/{month}/pdf").status == 401, "PDF ohne Anmeldung erreichbar")
    fresh.close()


def strict_addresses(run):
    page = run.page
    for path in ["/posjete?dana=8", "/posjete?dana=abc", "/posjete?sajt=gibt-es-nicht", "/posjete?sajt=../x", "/dostupnost?dana=180", "/izvjestaji?mjesec=2026-13",
                 "/izvjestaji?mjesec=1999-01", f"/projekti/{WEB}?dana=365", "/projekti/gibt-es-nicht", "/projekti/a0000000-0000-4000-8000-000000000021"]:
        run.goto(path, status=404)
        run.check(page.locator("aside nav, nav.panel-tabbar").count() >= 1, f"{path}: 404 ohne Rahmen")
        run.check(page.locator("main h1").count() == 1, f"{path}: 404 ohne Überschrift")
        run.check("zweiter-test" not in page.locator("body").inner_text(), f"{path}: zeigt fremde Daten")
    run.goto(f"/posjete?sajt={SITE}&dana=7")
    run.check(page.locator("main svg g > rect").count() == 7, "eigene Website mit Zeitraum geht nicht")


def reduced_motion(run):
    context, page = run.second_context(reduced_motion="reduce")
    for path in ["/", "/posjete", "/dostupnost", f"/projekti/{APP}"]:
        page.goto(run.base + path, wait_until="domcontentloaded")
        page.wait_for_timeout(60)
        # sofort im Endzustand: keine wartenden Karten, Zahlen stehen, nichts läuft
        state = page.evaluate(
            """(() => {
                 const counts = [...document.querySelectorAll('main span.sr-only + span[aria-hidden]')];
                 const moving = [...document.querySelectorAll('main *')].filter((el) => { const s = getComputedStyle(el); return s.animationName !== 'none' && s.animationPlayState === 'running'; }).length;
                 return { hold: document.querySelectorAll('[data-phase="hold"]').length, moving,
                          wrong: counts.filter((el) => el.textContent !== el.previousElementSibling.textContent).length, counts: counts.length };
               })()"""
        )
        run.check(state["hold"] == 0, f"{path}: mit reduzierter Bewegung warten {state['hold']} Karten")
        run.check(state["moving"] == 0, f"{path}: mit reduzierter Bewegung laufen {state['moving']} Animationen")
        run.check(state["wrong"] == 0 and state["counts"] > 0, f"{path}: Zahlen stehen nicht sofort im Endwert ({state})")
    context.close()


def without_javascript(run):
    """Ohne JavaScript: Inhalte lesbar (Zahlen, Diagramme, Tabellen), Umschalter sind echte Links, PDF ist ein Link."""
    context, page = run.second_context(java_script_enabled=False)
    page.goto(run.base + "/posjete", wait_until="load")
    text = page.locator("main").inner_text()
    run.check(page.locator("main svg g > rect").count() == 30, "ohne JavaScript: Diagramm fehlt")
    run.check(page.locator("main .sr-only table tbody tr").count() >= 30, "ohne JavaScript: Tabelle fehlt")
    run.check(re.search(r"\d\.\d{3}", text) is not None, "ohne JavaScript: Zahlen fehlen")
    run.check(page.locator('[data-phase="hold"]').count() == 0, "ohne JavaScript: Karten im Wartezustand")
    html = page.content()
    main = html[html.find("<main"): html.find("</main>")]
    run.check(not re.search(r"\sstyle=\"", main), "Inline-Style im HTML (die strenge CSP des gebauten Servers ließe ihn nicht zu)")
    run.capture_page = page
    run.shooting = True  # Playwright legt für das Foto kurz ein Stylesheet in die Seite (die strenge CSP weist es ab)
    page.screenshot(path=os.path.join(run.out, f"{run.name}-ohne-javascript.png"), full_page=not run.mobile)
    run.shooting = False
    run.shots.append(f"{run.name}-ohne-javascript.png")
    page.locator('main [role="group"][data-n="4"] a').nth(0).click()
    page.wait_for_load_state("load")
    run.check(page.url.endswith("/posjete?dana=7") and page.locator("main svg g > rect").count() == 7, "ohne JavaScript: Umschalter geht nicht")
    for path in ["/", "/dostupnost", "/domeni", f"/projekti/{WEB}"]:
        page.goto(run.base + path, wait_until="load")
        html = page.content()
        main = html[html.find("<main"): html.find("</main>")]
        run.check(not re.search(r"\sstyle=\"", main), f"{path}: Inline-Style im HTML")
        run.check(len(page.locator("main").inner_text()) > 200, f"{path}: ohne JavaScript leer")
    page.goto(run.base + "/izvjestaji", wait_until="load")
    href = page.locator("main a[download]").first.get_attribute("href") or ""
    run.check(href.startswith("/api/reports/"), "ohne JavaScript: PDF ist kein Link")
    context.close()


def rights(run):
    """Der zweite Kunde sieht in keinem lesenden Bereich etwas vom ersten."""
    other = Run(run.browser, run.options, run.out, run.name + "-zweiter", run.base, run.mobile)
    if not other.register("zweiter"):
        run.check(False, "zweiter Beispielkunde lässt sich nicht registrieren")
        other.context.close()
        return
    page = other.page
    for path in ["/", "/posjete", "/dostupnost", "/domeni", "/projekti/a0000000-0000-4000-8000-000000000021"]:
        other.goto(path)
        body = page.locator("body").inner_text()
        for mark in MARKS_TEST:
            other.check(mark not in body, f"zweiter Kunde sieht „{mark}“ auf {path}")
        other.check(page.locator("main h1").count() == 1, f"zweiter Kunde: {path} ohne Überschrift")
        other.layout(f"zweiter {path}")
    other.goto("/")
    other.check("zweiter-test.example" in page.locator("main").inner_text(), "zweiter Kunde sieht sein eigenes Projekt nicht")
    other.check(page.locator('main a[href="/izvjestaji"]').count() == 0, "zweiter Kunde: Link zu einem Bereich, den er nicht hat")
    other.shot("zweiter-start")
    # Bereich, den er nicht hat, und fremde Kennungen
    for path in ["/izvjestaji", f"/projekti/{WEB}", f"/posjete?sajt={SITE}"]:
        other.goto(path, status=404)
        body = page.locator("body").inner_text()
        for mark in MARKS_TEST:
            other.check(mark not in body, f"zweiter Kunde sieht „{mark}“ auf {path}")
    reply = page.request.get(f"{run.base}/api/reports/2026-10/pdf")
    other.check(reply.status == 404 and "pdf" not in reply.headers.get("content-type", ""), f"zweiter Kunde bekommt ein fremdes PDF (Status {reply.status})")
    run.problems += other.problems
    run.console += other.console
    run.shots += other.shots
    other.context.close()


def third_customer(run):
    """Umschalter „Website“ und „Monat“ – braucht den dritten Beispielkunden (zwei Websites, 14 Monate)."""
    third = Run(run.browser, run.options, run.out, run.name + "-dritter", run.base, run.mobile)
    if not third.register("dritter"):
        print("   – dritter Beispielkunde ist dem Server nicht bekannt (Neustart nötig): Website-/Monats-Umschalter übersprungen")
        third.context.close()
        return False
    page = third.page
    third.goto("/")
    third.check(page.locator('main section[data-tone="warn"]').count() == 1, "dritter: Ampel zeigt den Hinweis nicht (Domain läuft in 9 Tagen ab)")
    third.layout("dritter Start")
    third.shot("dritter-start")
    third.goto("/posjete")
    sites = page.locator('main header [role="group"]:not([data-n]) a')
    third.check(sites.count() == 2, "dritter: Umschalter „Website“ fehlt")
    first_total = page.locator("main dl dd").first.inner_text()
    sites.nth(1).click()
    page.wait_for_url(re.compile(r"/posjete\?sajt="))
    third.wait_js("!document.querySelector('main [aria-busy=\"true\"]')")
    third.check(sites.nth(1).get_attribute("aria-current") == "true", "dritter: zweite Website nicht gewählt")
    third.check(page.locator("main dl dd").first.inner_text() != first_total, "dritter: Zahlen wechseln nicht mit der Website")
    page.locator('main [role="group"][data-n="4"] a').nth(0).click()
    page.wait_for_url(re.compile(r"sajt=.*dana=7"))
    third.wait_js("document.querySelectorAll('main svg g > rect').length === 7")
    third.layout("dritter Posjete")
    third.shot("dritter-posjete")
    third.goto("/izvjestaji")
    months = page.locator('main [role="group"] a[href*="mjesec="]')
    third.check(months.count() == 13, f"dritter: {months.count() + 1} Monate statt 14")
    title = page.locator("main h2#izvjestaj").inner_text()
    months.nth(4).click()
    page.wait_for_url(re.compile(r"mjesec=\d{4}-\d{2}"))
    third.wait_js("!document.querySelector('main [aria-busy=\"true\"]')")
    third.check(page.locator("main h2#izvjestaj").inner_text() != title, "dritter: Monat wechselt nicht")
    third.check(page.locator("main table").count() >= 2, "dritter: Bericht ohne Tabellen")
    third.layout("dritter Izvještaji")
    third.shot("dritter-izvjestaji")
    for path in ["/dostupnost", "/domeni", "/projekti/a0000000-0000-4000-8000-000000000031", "/projekti/a0000000-0000-4000-8000-000000000033"]:
        third.goto(path)
        third.layout(f"dritter {path}")
    run.problems += third.problems
    run.console += third.console
    run.shots += third.shots
    third.context.close()
    return True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=".data/screenshots/lesen")
    parser.add_argument("--base", default="http://localhost:3020")
    parser.add_argument("--browser", default="beide", choices=["webkit", "chromium", "beide"])
    parser.add_argument("--profile", default="beide", choices=["desktop", "iphone", "beide"])
    args = parser.parse_args()
    out = args.out if os.path.isabs(args.out) else os.path.join(ROOT, args.out)
    os.makedirs(out, exist_ok=True)
    browsers = ["webkit", "chromium"] if args.browser == "beide" else [args.browser]
    profiles = ["desktop", "iphone"] if args.profile == "beide" else [args.profile]
    report = []

    with sync_playwright() as p:
        for browser_name in browsers:
            browser = getattr(p, browser_name).launch()
            for profile in profiles:
                name = f"{browser_name}-{profile}"
                print(f"== {name}")
                if profile == "iphone":
                    options = dict(p.devices["iPhone 15"])
                    options.pop("default_browser_type", None)
                else:
                    options = {"viewport": {"width": 1440, "height": 900}}
                options["accept_downloads"] = True
                run = Run(browser, options, out, name, args.base, profile == "iphone")
                third = None
                try:
                    if not run.register("test"):
                        raise RuntimeError("Registrierung über die Einladung geht nicht")
                    for step in (pages_in_three_languages, overview, switchers, keyboard, pointer, pdf, strict_addresses, reduced_motion, without_javascript, rights):
                        print(f" - {step.__name__}")
                        before = len(run.console)
                        step(run)
                        if step is not pages_in_three_languages:
                            run.check(len(run.console) == before, f"{step.__name__}: Konsole: {run.console[before:before + 2]}")
                    print(" - third_customer")
                    third = third_customer(run)
                except Exception as error:  # noqa: BLE001
                    run.problems.append(f"abgebrochen: {error}")
                    print(f"   ✗ abgebrochen: {error}")
                    try:
                        run.page.screenshot(path=os.path.join(out, f"{name}-abbruch.png"))
                    except Exception:  # noqa: BLE001
                        pass
                report.append({"lauf": name, "auffaelligkeiten": run.problems, "konsole": run.console, "dritterKunde": third, "bilder": run.shots})
                print(f"   {len(run.problems)} Auffälligkeiten, {len(run.shots)} Bilder")
                run.context.close()
            browser.close()

    with open(os.path.join(out, "bericht-lesen.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    total = sum(len(r["auffaelligkeiten"]) for r in report)
    print(f"\nGesamt: {total} Auffälligkeiten in {len(report)} Läufen. Bericht: {os.path.join(out, 'bericht-lesen.json')}")
    sys.exit(1 if total else 0)


if __name__ == "__main__":
    main()
