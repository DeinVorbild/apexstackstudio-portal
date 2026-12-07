// Zona za klijente als Desktop-Programm (Windows, macOS).
//
// Das Fenster zeigt ausschließlich das Kundenpanel (Vorgabe: https://portal.apexstackstudio.com). Die Seite
// bekommt keine Rechte an der App – sie läuft wie in einem Browser, mit eigenem Cookie-Speicher:
// - Navigation bleibt auf der Adresse des Panels. Alles andere (Links in Mails, fremde Seiten, mailto:)
//   öffnet der Standard-Browser bzw. das Mailprogramm des Rechners.
// - Neue Fenster (target="_blank") gibt es nicht; die Adresse geht an den Browser.
// - Heruntergeladene Dateien (Rechnungen, Anhänge) landen im Ordner „Downloads“ und werden dort gezeigt.
//
// Andere Adresse (Test): beim Bauen APEX_PORTAL_URL setzen, z. B. APEX_PORTAL_URL=http://localhost:3020/
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use tauri::webview::{DownloadEvent, NewWindowResponse};
use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

const DEFAULT_URL: &str = "https://portal.apexstackstudio.com/";

fn portal_url() -> Url {
    let raw = option_env!("APEX_PORTAL_URL").filter(|s| !s.trim().is_empty()).unwrap_or(DEFAULT_URL);
    Url::parse(raw).expect("APEX_PORTAL_URL ist keine gültige Adresse")
}

fn same_origin(a: &Url, b: &Url) -> bool {
    a.scheme() == b.scheme() && a.host_str() == b.host_str() && a.port_or_known_default() == b.port_or_known_default()
}

/// Nur diese Arten von Adressen gibt die App an den Rechner weiter.
fn external(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https" | "mailto" | "tel")
}

/// „rechnung.pdf“ → „rechnung (1).pdf“, falls es die Datei schon gibt.
fn free_path(dir: &Path, name: &str) -> PathBuf {
    let clean: String = name
        .chars()
        .map(|c| if c.is_control() || "\\/:*?\"<>|".contains(c) { '_' } else { c })
        .collect();
    let clean = clean.trim().trim_start_matches('.');
    let clean = if clean.is_empty() { "datoteka" } else { clean };
    let first = dir.join(clean);
    if !first.exists() {
        return first;
    }
    let (stem, ext) = match clean.rfind('.') {
        Some(i) if i > 0 => (&clean[..i], &clean[i..]),
        _ => (clean, ""),
    };
    (1..1000)
        .map(|n| dir.join(format!("{stem} ({n}){ext}")))
        .find(|p| !p.exists())
        .unwrap_or(first)
}

fn main() {
    let portal = portal_url();

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(move |app| {
            let handle = app.handle().clone();
            let nav = (portal.clone(), handle.clone());
            let popup = handle.clone();
            let dl_handle = handle.clone();
            // Ziel je Download merken: macOS meldet beim Ende keinen Pfad
            let targets: Arc<Mutex<HashMap<String, PathBuf>>> = Arc::new(Mutex::new(HashMap::new()));

            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(portal.clone()))
                .title("ApexStackStudio")
                .inner_size(1320.0, 880.0)
                .min_inner_size(380.0, 560.0)
                .center()
                .background_color(tauri::webview::Color(250, 248, 244, 255))
                .on_navigation(move |url| {
                    let (portal, handle) = &nav;
                    if same_origin(url, portal) || matches!(url.scheme(), "about" | "blob" | "data") {
                        return true;
                    }
                    if external(url) {
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    false
                })
                .on_new_window(move |url, _features| {
                    if external(&url) {
                        let _ = popup.opener().open_url(url.as_str(), None::<&str>);
                    }
                    NewWindowResponse::Deny
                })
                .on_download(move |_webview, event| {
                    match event {
                        DownloadEvent::Requested { url, destination } => {
                            let Ok(dir) = dl_handle.path().download_dir() else { return false };
                            let name = destination
                                .file_name()
                                .map(|n| n.to_string_lossy().into_owned())
                                .or_else(|| url.path_segments().and_then(|mut s| s.next_back().map(str::to_owned)))
                                .unwrap_or_else(|| "datoteka".into());
                            let path = free_path(&dir, &name);
                            *destination = path.clone();
                            if let Ok(mut map) = targets.lock() {
                                map.insert(url.to_string(), path);
                            }
                            true
                        }
                        DownloadEvent::Finished { url, path, success } => {
                            let stored = targets.lock().ok().and_then(|mut map| map.remove(url.as_str()));
                            if success {
                                if let Some(file) = path.or(stored) {
                                    let _ = dl_handle.opener().reveal_item_in_dir(file);
                                }
                            }
                            true
                        }
                        _ => true,
                    }
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Zona za klijente konnte nicht gestartet werden");
}
