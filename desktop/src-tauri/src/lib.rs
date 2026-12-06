use tauri::{Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

/// The site the app shows. It gets no access to Tauri's APIs: no capability lists it as a remote URL.
const SITE: &str = "https://jarvisai.expo.app";
/// The page that finishes Google sign-in in your normal browser (Google won't sign in inside an app's web view)
const CONNECT_PATH: &str = "/connect-desktop";

/// JarvisAI's desktop app: a window onto https://jarvisai.expo.app.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_opener::init())
    .setup(|app| {
      let site: Url = SITE.parse().expect("the site address is valid");
      let handle = app.handle().clone();
      WebviewWindowBuilder::new(app, "main", WebviewUrl::External(site.clone()))
        .title("JarvisAI")
        .inner_size(1200.0, 800.0)
        .min_inner_size(420.0, 600.0)
        .center()
        .resizable(true)
        // tells the site it's inside the desktop app, so "Continue with Google" goes through the browser
        .initialization_script("window.__JARVIS_DESKTOP__ = true;")
        .on_navigation(move |url| {
          // the browser sign-in page opens in your default browser instead of in this window
          let connect = url.scheme() == "https" && url.host_str() == site.host_str() && url.path() == CONNECT_PATH;
          if connect {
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
