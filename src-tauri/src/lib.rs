mod library;

use std::path::Path;
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_fs::FsExt;

/// Files named on a command line, held until the window takes them.
#[derive(Default)]
struct OpenedFiles(Mutex<Vec<String>>);

#[tauri::command]
fn take_opened_files(files: State<OpenedFiles>) -> Vec<String> {
    std::mem::take(&mut *files.0.lock().unwrap())
}

/// Queues the files among `args` and tells the window there are files to open.
fn queue_files(app: &AppHandle, args: &[String], cwd: &Path) {
    let paths: Vec<_> = args
        .iter()
        .filter(|arg| !arg.starts_with('-'))
        .map(|arg| cwd.join(arg))
        .filter(|path| path.is_file())
        .collect();
    if paths.is_empty() {
        return;
    }
    let scope = app.fs_scope();
    let state = app.state::<OpenedFiles>();
    let mut queue = state.0.lock().unwrap();
    for path in paths {
        // The file may sit outside the static scope, such as on another disk or in a portal.
        let _ = scope.allow_file(&path);
        queue.push(path.to_string_lossy().into_owned());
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
            queue_files(app, argv.get(1..).unwrap_or_default(), Path::new(&cwd));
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
            let args: Vec<String> = std::env::args_os()
                .skip(1)
                .filter_map(|arg| arg.into_string().ok())
                .collect();
            queue_files(app.handle(), &args, &std::env::current_dir()?);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Waffle");
}
