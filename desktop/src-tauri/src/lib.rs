/// JarvisAI's desktop app is a window onto https://jarvisai.expo.app (set as frontendDist in tauri.conf.json).
/// The site gets no access to Tauri's APIs: no capability lists it as a remote URL.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .run(tauri::generate_context!())
    .expect("error while running JarvisAI");
}
