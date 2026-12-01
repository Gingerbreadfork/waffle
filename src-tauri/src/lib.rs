mod library;

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_fs::FsExt;

/// Files named on a command line, held until the window takes them.
#[derive(Default)]
struct OpenedFiles(Mutex<Vec<String>>);

#[tauri::command]
fn take_opened_files(files: State<OpenedFiles>) -> Vec<String> {
    std::mem::take(&mut *files.0.lock().unwrap_or_else(|e| e.into_inner()))
}

/// Queues the files named in command line `args`, relative to `cwd`.
fn queue_args(app: &AppHandle, args: impl IntoIterator<Item = OsString>, cwd: &Path) {
    let paths = args
        .into_iter()
        .filter(|arg| !arg.to_string_lossy().starts_with('-'))
        .map(|arg| cwd.join(arg))
        .collect();
    queue_paths(app, paths);
}

/// Queues the files among `paths` and tells the window there are files to open.
fn queue_paths(app: &AppHandle, paths: Vec<PathBuf>) {
    let paths: Vec<_> = paths.into_iter().filter(|path| path.is_file()).collect();
    if paths.is_empty() {
        return;
    }
    let scope = app.fs_scope();
    let state = app.state::<OpenedFiles>();
    let mut queue = state.0.lock().unwrap_or_else(|e| e.into_inner());
    for path in paths {
        // The window can only name files by UTF-8 paths.
        let Some(text) = path.to_str() else {
            log::warn!("Skipping {}, whose path isn't UTF-8", path.display());
            continue;
        };
        // The file may sit outside the static scope, such as on another disk or in a portal.
        let _ = scope.allow_file(&path);
        queue.push(text.to_owned());
    }
    drop(queue);
    let _ = app.emit("opened-files", ());
}

/// WebKitGTK leaves spell checking off until the app turns it on for a set of languages.
#[cfg(target_os = "linux")]
fn enable_spell_checking(app: &AppHandle) {
    use webkit2gtk::{WebContextExt, WebViewExt};

    let locale = ["LC_ALL", "LC_MESSAGES", "LANG"]
        .iter()
        .filter_map(|key| std::env::var(key).ok())
        .find(|value| !value.is_empty())
        .unwrap_or_default();
    let language = locale
        .split(['.', '@'])
        .next()
        .unwrap_or_default()
        .to_owned();
    let language = match language.as_str() {
        "" | "C" | "POSIX" => "en_US".to_owned(),
        _ => language,
    };
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.with_webview(move |webview| {
            if let Some(context) = webview.inner().context() {
                context.set_spell_checking_enabled(true);
                context.set_spell_checking_languages(&[language.as_str()]);
            }
        });
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // A second launch, such as opening a file from the file manager, hands its files to this one.
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            queue_args(
                app,
                argv.into_iter().skip(1).map(OsString::from),
                Path::new(&cwd),
            );
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_process::init())
        .manage(OpenedFiles::default())
        .manage(library::BackedUp::default())
        .invoke_handler(tauri::generate_handler![
            take_opened_files,
            library::library_list,
            library::library_put,
            library::library_remove,
        ])
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            // A Flatpak is updated by Flathub, never by the app itself.
            if !cfg!(debug_assertions) && std::env::var_os("FLATPAK_ID").is_none() {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            #[cfg(target_os = "linux")]
            enable_spell_checking(app.handle());
            // The page shows the window once it has painted. This catches a page that never does.
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(3));
                if let Some(window) = handle.get_webview_window("main") {
                    let _ = window.show();
                }
            });
            queue_args(
                app.handle(),
                std::env::args_os().skip(1),
                &std::env::current_dir()?,
            );
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Waffle")
        .run(|app, event| {
            // macOS hands over files opened from Finder as an event rather than arguments.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = event {
                let paths = urls
                    .into_iter()
                    .filter_map(|url| url.to_file_path().ok())
                    .collect();
                queue_paths(app, paths);
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app, event);
        });
}
