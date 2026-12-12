use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

/// The site the main window shows. Its only access to Tauri's APIs is Jarvis Code's project folder: the folder dialog
/// and files inside the folder you pick, never secret files and never commands (capabilities/main-folder.json).
const SITE: &str = "https://jarvisai.expo.app";
/// The page that finishes Google sign-in in your normal browser (Google won't sign in inside an app's web view)
const CONNECT_PATH: &str = "/connect-desktop";
/// The site asks for the Jarvis Code window by going to this address; the app opens the window instead of the page
const CODE_WINDOW_PATH: &str = "/desktop-code";

/// Opens the Jarvis Code window, or brings it forward if it's already open. It shows the app's own bundled page
/// (desktop/code-window/desktop.html), never the website, and it is the only window allowed to use the folder, file, command and web
/// request plugins (capabilities/code.json).
fn open_code_window(app: &AppHandle) -> tauri::Result<()> {
  if let Some(window) = app.get_webview_window("code") {
    let _ = window.unminimize();
    return window.set_focus();
  }
  WebviewWindowBuilder::new(app, "code", WebviewUrl::App("desktop.html".into()))
    .title("Jarvis Code")
    .inner_size(1100.0, 800.0)
    .min_inner_size(520.0, 560.0)
    .center()
    .resizable(true)
    .build()?;
  Ok(())
}

/// Called by the Jarvis Code window to sign in. The main window, where you're already signed in, shows
/// "Connect Jarvis Code?" with the same short code; pressing Connect there signs the Code window in.
#[tauri::command]
fn connect_code_window(app: AppHandle, challenge: String) -> Result<(), String> {
  let valid = challenge.len() == 43 && challenge.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_');
  if !valid {
    return Err("That sign-in code isn't valid.".into());
  }
  let main = app.get_webview_window("main").ok_or_else(|| "The JarvisAI window isn't open.".to_string())?;
  let url: Url = format!("{SITE}{CONNECT_PATH}?challenge={challenge}&in_app=1")
    .parse()
    .map_err(|_| "That sign-in address isn't valid.".to_string())?;
  main.navigate(url).map_err(|error| error.to_string())?;
  let _ = main.unminimize();
  main.set_focus().map_err(|error| error.to_string())?;
  Ok(())
}

/// JarvisAI's desktop app: a window onto https://jarvisai.expo.app, plus the Jarvis Code window.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_shell::init())
    .plugin(tauri_plugin_http::init())
    .plugin(tauri_plugin_store::Builder::new().build())
    .invoke_handler(tauri::generate_handler![connect_code_window])
    .setup(|app| {
      let site: Url = SITE.parse().expect("the site address is valid");
      let handle = app.handle().clone();
      WebviewWindowBuilder::new(app, "main", WebviewUrl::External(site.clone()))
        .title("JarvisAI")
        .inner_size(1200.0, 800.0)
        .min_inner_size(420.0, 600.0)
        .center()
        .resizable(true)
        // tells the site it's inside the desktop app (so "Continue with Google" goes through the browser), and that
        // this version can open the Jarvis Code window
        // and (11.1) that Jarvis Code can open a project folder right in this window
        .initialization_script("window.__JARVIS_DESKTOP__ = true; window.__JARVIS_DESKTOP_CODE__ = true; window.__JARVIS_DESKTOP_FOLDER__ = true;")
        .on_navigation(move |url| {
          let on_site = url.scheme() == "https" && url.host_str() == site.host_str();
          // older pages of the site ask for the separate Jarvis Code window here; it still opens if asked
          if on_site && url.path() == CODE_WINDOW_PATH {
            let app = handle.clone();
            // opened after this navigation has been turned down, not from inside it
            tauri::async_runtime::spawn(async move {
              let _ = open_code_window(&app);
            });
            return false;
          }
          // the browser sign-in page opens in your default browser instead of in this window; the in-app version
          // that the Jarvis Code window asks for (in_app=1) stays here, where you're already signed in
          let in_app = url.query_pairs().any(|(key, value)| key == "in_app" && value == "1");
          if on_site && url.path() == CONNECT_PATH && !in_app {
            let _ = handle.opener().open_url(url.as_str(), None::<&str>);
            return false;
          }
          true
        })
        .build()?;
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running JarvisAI");
}
