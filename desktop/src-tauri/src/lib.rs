use tauri::utils::config::WindowEffectsConfig;
use tauri::window::{Effect, EffectState};
use tauri::{AppHandle, Manager, Runtime, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_window_state::StateFlags;

/// The site the main window shows. Its only access to Tauri's APIs is Jarvis Code's project folder: the folder dialog
/// and files inside the folder you pick, never secret files and never commands (capabilities/main-folder.json).
const SITE: &str = "https://jarvisai.expo.app";
/// The page that finishes Google sign-in in your normal browser (Google won't sign in inside an app's web view)
const CONNECT_PATH: &str = "/connect-desktop";

/// What the window got from the system, told to its page as `window.__JARVIS_DESKTOP_CHROME__` (versions of the app
/// before 11.1 don't set it, and the site then looks exactly as before).
/// - material: "vibrancy" on macOS (Liquid Glass on macOS 26, the sidebar vibrancy material below that), "mica" on
///   Windows 11, "none" on Windows 10 (the window stays opaque and native)
/// - titleBar: "overlay" on macOS (the page runs under the window buttons and draws its own title bar), "native" on Windows
struct Chrome {
  material: &'static str,
  title_bar: &'static str,
  platform: &'static str,
}

/// The left edge of the macOS window buttons, in points from the window's left edge
#[cfg(target_os = "macos")]
const TRAFFIC_LIGHTS_X: f64 = 16.0;
/// How tall the page's own title bar is, so the window buttons sit in its middle
const MAIN_TITLE_BAR: f64 = 48.0;

#[cfg(target_os = "macos")]
fn chrome() -> Chrome {
  Chrome { material: "vibrancy", title_bar: "overlay", platform: "macos" }
}

/// Mica only exists on Windows 11 (build 22000 and later); on Windows 10 the window stays opaque with its usual frame
#[cfg(target_os = "windows")]
fn chrome() -> Chrome {
  let windows_11 = windows_version::OsVersion::current().build >= 22000;
  Chrome { material: if windows_11 { "mica" } else { "none" }, title_bar: "native", platform: "windows" }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn chrome() -> Chrome {
  Chrome { material: "none", title_bar: "native", platform: "other" }
}

impl Chrome {
  /// The script that tells the page what the window got
  fn script(&self) -> String {
    format!(
      "window.__JARVIS_DESKTOP_CHROME__ = Object.freeze({{ material: '{}', titleBar: '{}', platform: '{}' }});",
      self.material, self.title_bar, self.platform
    )
  }

  /// The window's material behind a see-through page. On macOS Tauri uses the first effect (Liquid Glass) on macOS 26
  /// and later, and the second (the sidebar vibrancy material) on older versions.
  fn effects(&self) -> WindowEffectsConfig {
    let effects = match self.material {
      "vibrancy" => vec![Effect::LiquidGlassRegular, Effect::Sidebar],
      "mica" => vec![Effect::Mica],
      _ => Vec::new(),
    };
    WindowEffectsConfig { effects, state: Some(EffectState::FollowsWindowActiveState), ..Default::default() }
  }

  /// Applies the material and the title bar style to a window being built. `title_bar` is the height of the page's own
  /// title bar, used to centre the macOS window buttons in it.
  fn apply<'a, R: Runtime, M: Manager<R>>(&self, builder: WebviewWindowBuilder<'a, R, M>, title_bar: f64) -> WebviewWindowBuilder<'a, R, M> {
    let builder = if self.material == "none" { builder } else { builder.transparent(true).effects(self.effects()) };
    #[cfg(target_os = "macos")]
    let builder = builder
      .title_bar_style(tauri::TitleBarStyle::Overlay)
      .hidden_title(true)
      // the buttons are about 14 points tall
      .traffic_light_position(tauri::LogicalPosition::new(TRAFFIC_LIGHTS_X, ((title_bar - 14.0) / 2.0).round()));
    #[cfg(not(target_os = "macos"))]
    let _ = title_bar;
    builder.initialization_script(self.script())
  }
}

/// JarvisAI's desktop app: one window onto https://jarvisai.expo.app. Jarvis Code works in it, on a folder you pick.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    // remembers each window's size and place (and whether it was maximized) between launches; no page can use it
    .plugin(
      tauri_plugin_window_state::Builder::new()
        .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
        .build(),
    )
    .setup(|app| {
      let site: Url = SITE.parse().expect("the site address is valid");
      let handle = app.handle().clone();
      let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(site.clone()))
        .title("JarvisAI")
        .inner_size(1200.0, 800.0)
        // the website's desktop layout starts at 1024; from 960 it shows its narrow layout
        .min_inner_size(960.0, 640.0)
        .center()
        .resizable(true)
        // tells the site it's inside the desktop app (so "Continue with Google" goes through the browser), and that
        // Jarvis Code can open a project folder right in this window
        .initialization_script("window.__JARVIS_DESKTOP__ = true; window.__JARVIS_DESKTOP_FOLDER__ = true;")
        .on_navigation(move |url| {
          let on_site = url.scheme() == "https" && url.host_str() == site.host_str();
          // the browser sign-in page opens in your default browser instead of in this window
          if on_site && url.path() == CONNECT_PATH {
            let _ = handle.opener().open_url(url.as_str(), None::<&str>);
            return false;
          }
          true
        });
      chrome().apply(builder, MAIN_TITLE_BAR).build()?;
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running JarvisAI");
}
