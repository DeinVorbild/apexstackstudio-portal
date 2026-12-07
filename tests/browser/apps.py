"""
Sortierte Ansicht im Browser (Playwright, Python): Startseite (Sajtovi · Aplikacije · Sistem u pozadini),
/aplikacije, /dostupnost und Projektseiten einer App und des Servers – in WebKit und Chromium, Bildschirm
und iPhone, in me und de. Prüft Status, Konsole, kein seitliches Überstehen (320/393/768/1024/1440),
nichts abgeschnitten, die drei Abschnitte, Store-Weg und Anker.

Aufruf (aus dem Projektordner, Server im Beispielmodus):
  <python mit playwright> -I tests/browser/apps.py --out .data/screenshots/apps-sortierung [--base http://localhost:3020]
"""
import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lesen import LOCALE, ROOT, Run  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

DRIVER_IOS = "a0000000-0000-4000-8000-000000000003"
SERVER = "a0000000-0000-4000-8000-000000000005"
PAGES = ["/", "/aplikacije", "/dostupnost", f"/projekti/{DRIVER_IOS}", f"/projekti/{SERVER}"]
LABEL = {"/": "start", "/aplikacije": "aplikacije", "/dostupnost": "dostupnost", f"/projekti/{DRIVER_IOS}": "projekat-app", f"/projekti/{SERVER}": "projekat-server"}


def checks(run, lang, path):
    page = run.page
    text = page.locator("main").inner_text()
    if path == "/":
        heads = page.locator("main h2").all_inner_texts()
        want = {"me": ["Sajtovi", "Aplikacije", "Sistem u pozadini"], "de": ["Websites", "Apps", "Technik im Hintergrund"]}[lang]
        for h in want:
            run.check(h in heads, f"{lang} start: Abschnitt „{h}“ fehlt ({heads})")
        run.check(page.locator('main a[href="/aplikacije#aplikacija-za-vozace"]').count() == 1, f"{lang} start: Link zur App-Gruppe fehlt")
        run.check(text.count("Aplikacija za vozače") >= 1, f"{lang} start: App-Gruppe fehlt")
        # iOS + Android derselben App in EINER Karte, gleicher nächster Schritt nur einmal
        run.check(text.count("Objavljujemo aplikaciju za vozače") == 1, f"{lang} start: nächster Schritt doppelt/fehlt")
        run.check(page.locator('main [data-state="up"] svg').count() >= 1, f"{lang} start: Server-Szene (läuft) fehlt")
    if path == "/aplikacije":
        run.check(page.locator("#aplikacija-za-vozace").count() == 1, f"{lang} aplikacije: Anker fehlt")
        run.check(page.locator('main ol[aria-label]').count() >= 4, f"{lang} aplikacije: Store-Weg fehlt")
        run.check(("Konačno jednostavno" in text), f"{lang} aplikacije: Bewertungen fehlen")
    if path == "/dostupnost":
        heads = page.locator("main h2").all_inner_texts()
        want = {"me": ["Sajtovi", "Sistem u pozadini"], "de": ["Websites", "Technik im Hintergrund"]}[lang]
        for h in want:
            run.check(h in heads, f"{lang} dostupnost: Gruppe „{h}“ fehlt ({heads})")
        run.check("Server za aplikacije" in text, f"{lang} dostupnost: Projektname statt Adresse fehlt")
    if path == f"/projekti/{SERVER}":
        run.check(page.locator('main [data-state="up"] svg').count() == 1, f"{lang} projekat-server: Server-Szene fehlt")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=".data/screenshots/apps-sortierung")
    parser.add_argument("--base", default="http://localhost:3020")
    parser.add_argument("--down-base", default=None, help="zweiter Server mit APEX_CC_MOCK_CASE=system_down")
    args = parser.parse_args()
    out = args.out if os.path.isabs(args.out) else os.path.join(ROOT, args.out)
    os.makedirs(out, exist_ok=True)
    report = []
    with sync_playwright() as p:
        for browser_name in ["webkit", "chromium"]:
            browser = getattr(p, browser_name).launch()
            for profile in ["desktop", "iphone"]:
                name = f"{browser_name}-{profile}"
                print(f"== {name}")
                if profile == "iphone":
                    options = dict(p.devices["iPhone 15"])
                    options.pop("default_browser_type", None)
                else:
                    options = {"viewport": {"width": 1440, "height": 900}}
                run = Run(browser, options, out, name, args.base, profile == "iphone")
                try:
                    if not run.register("test"):
                        raise RuntimeError("Registrierung geht nicht")
                    for lang in ["me", "de"]:
                        run.language(lang)
                        for path in PAGES:
                            before = len(run.console)
                            run.goto(path)
                            run.page.wait_for_load_state("networkidle")
                            run.check(run.page.locator("main h1").count() == 1, f"{lang} {path}: nicht genau eine h1")
                            checks(run, lang, path)
                            run.layout(f"{lang} {path}")
                            run.check(len(run.console) == before, f"{lang} {path}: Konsole: {run.console[before:before + 2]}")
                            run.shot(f"{lang}-{LABEL[path]}")
                    run.language("me")
                except Exception as error:  # noqa: BLE001
                    run.problems.append(f"abgebrochen: {error}")
                    print(f"   ✗ abgebrochen: {error}")
                    try:
                        run.page.screenshot(path=os.path.join(out, f"{name}-abbruch.png"))
                    except Exception:  # noqa: BLE001
                        pass
                if args.down_base:
                    down = Run(browser, options, out, f"{name}-ausfall", args.down_base, profile == "iphone")
                    try:
                        if not down.register("test"):
                            raise RuntimeError("Registrierung (Ausfall) geht nicht")
                        for path in ["/", f"/projekti/{SERVER}"]:
                            down.goto(path)
                            down.page.wait_for_load_state("networkidle")
                            down.check(down.page.locator('main [data-state="down"] svg').count() >= 1, f"ausfall {path}: Szene nicht rot")
                            down.check("Radimo na tome" in down.page.locator("main").inner_text(), f"ausfall {path}: „Radimo na tome“ fehlt")
                            down.layout(f"ausfall {path}")
                            down.shot("me-ausfall-" + LABEL[path])
                    except Exception as error:  # noqa: BLE001
                        down.problems.append(f"abgebrochen: {error}")
                    run.problems += down.problems
                    run.console += down.console
                    run.shots += down.shots
                    down.context.close()
                report.append({"lauf": name, "auffaelligkeiten": run.problems, "konsole": run.console, "bilder": run.shots})
                print(f"   {len(run.problems)} Auffälligkeiten, {len(run.shots)} Bilder")
                run.context.close()
            browser.close()
    with open(os.path.join(out, "bericht-apps.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    total = sum(len(r["auffaelligkeiten"]) for r in report)
    print(f"\nGesamt: {total} Auffälligkeiten in {len(report)} Läufen.")
    sys.exit(1 if total else 0)


if __name__ == "__main__":
    main()
