//! The document library: one JSON file per document under the app data directory.
//! Every write goes to a temporary file that is synced and then renamed over the
//! old one, so a crash leaves either the old document or the new one.

use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::Serialize;
use serde_json::{Map, Value};
use tauri::{AppHandle, Manager, State};

/// Ids of documents already backed up in this session.
#[derive(Default)]
pub struct BackedUp(Mutex<HashSet<String>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listing {
    docs: Vec<Value>,
    /// Files that could not be read, moved aside rather than overwritten.
    damaged: Vec<String>,
    damaged_dir: String,
}

fn root(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|e| e.to_string())
}

// Development builds keep their own documents so they never touch the installed app's.
fn docs_dir(root: &Path) -> PathBuf {
    root.join(if cfg!(debug_assertions) {
        "documents-dev"
    } else {
        "documents"
    })
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let tmp = path.with_extension("json.tmp");
    {
        let mut file = File::create(&tmp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
    }
    fs::rename(&tmp, path)?;
    #[cfg(unix)]
    if let Some(dir) = path.parent() {
        File::open(dir)?.sync_all()?;
    }
    Ok(())
}

fn move_aside(path: &Path, dir: &Path) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    let name = path.file_name().unwrap_or_default();
    fs::rename(path, dir.join(name))
}

/// Creates the documents folder, carrying over the single `library.json` that
/// earlier versions kept. The folder is filled under another name and renamed
/// into place, so an interrupted move is simply done again.
fn prepare(root: &Path, damaged: &mut Vec<String>) -> io::Result<PathBuf> {
    let dir = docs_dir(root);
    if dir.is_dir() {
        return Ok(dir);
    }
    let staging = dir.with_extension("partial");
    if staging.exists() {
        fs::remove_dir_all(&staging)?;
    }
    fs::create_dir_all(&staging)?;
    let old = root.join("library.json");
    if old.is_file() {
        let parsed = fs::read(&old)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Map<String, Value>>(&bytes).ok());
        match parsed {
            Some(map) => {
                for (id, doc) in map {
                    if valid_id(&id) && doc.is_object() {
                        write_atomic(
                            &staging.join(format!("{id}.json")),
                            &serde_json::to_vec(&doc)?,
                        )?;
                    }
                }
            }
            None => damaged.push("library.json".into()),
        }
    }
    fs::rename(&staging, &dir)?;
    if old.is_file() && !cfg!(debug_assertions) {
        let name = if damaged.is_empty() {
            "library.migrated.json"
        } else {
            "library.damaged.json"
        };
        fs::rename(&old, root.join(name))?;
    }
    Ok(dir)
}

#[tauri::command]
pub fn library_list(app: AppHandle) -> Result<Listing, String> {
    let root = root(&app)?;
    let mut damaged = Vec::new();
    let dir = prepare(&root, &mut damaged).map_err(|e| e.to_string())?;
    let damaged_dir = dir.join("damaged");
    let mut docs = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| e.to_string())? {
        let path = entry.map_err(|e| e.to_string())?.path();
        match path.extension().and_then(|e| e.to_str()) {
            Some("json") => {
                let doc = fs::read(&path)
                    .ok()
                    .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
                    .filter(Value::is_object);
                match doc {
                    Some(doc) => docs.push(doc),
                    None => {
                        if move_aside(&path, &damaged_dir).is_ok() {
                            damaged.push(
                                path.file_name()
                                    .unwrap_or_default()
                                    .to_string_lossy()
                                    .into_owned(),
                            );
                        }
                    }
                }
            }
            // Left over from a write that never finished; the document before it is intact.
            Some("tmp") => {
                let _ = fs::remove_file(&path);
            }
            _ => {}
        }
    }
    let damaged_dir = if damaged.iter().any(|name| name == "library.json") {
        root.to_string_lossy().into_owned()
    } else {
        damaged_dir.to_string_lossy().into_owned()
    };
    Ok(Listing {
        docs,
        damaged,
        damaged_dir,
    })
}

#[tauri::command]
pub fn library_put(app: AppHandle, backed_up: State<BackedUp>, doc: Value) -> Result<(), String> {
    let id = doc
        .get("id")
        .and_then(Value::as_str)
        .filter(|id| valid_id(id))
        .ok_or("document has no valid id")?;
    let dir = prepare(&root(&app)?, &mut Vec::new()).map_err(|e| e.to_string())?;
    let path = dir.join(format!("{id}.json"));
    // The first write in a session keeps the version it replaces.
    let first = backed_up
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(id.to_owned());
    if first && path.is_file() {
        let backups = dir.join("backup");
        fs::create_dir_all(&backups).map_err(|e| e.to_string())?;
        fs::copy(&path, backups.join(format!("{id}.json"))).map_err(|e| e.to_string())?;
    }
    let bytes = serde_json::to_vec(&doc).map_err(|e| e.to_string())?;
    write_atomic(&path, &bytes).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn library_remove(app: AppHandle, id: String) -> Result<(), String> {
    if !valid_id(&id) {
        return Err("invalid document id".into());
    }
    let dir = docs_dir(&root(&app)?);
    for path in [
        dir.join(format!("{id}.json")),
        dir.join("backup").join(format!("{id}.json")),
    ] {
        match fs::remove_file(&path) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => {}
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(name: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("waffle-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    fn carries_over_the_old_library() {
        let root = temp_root("migrate");
        fs::write(
            root.join("library.json"),
            r#"{"a-1":{"id":"a-1","content":"hi"},"../x":{"id":"../x"}}"#,
        )
        .unwrap();
        let mut damaged = Vec::new();
        let dir = prepare(&root, &mut damaged).unwrap();
        assert!(damaged.is_empty());
        assert!(dir.join("a-1.json").is_file());
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn keeps_an_unreadable_library() {
        let root = temp_root("damaged");
        fs::write(root.join("library.json"), "{\"a\": {\"id\": \"a\", \"cont").unwrap();
        let mut damaged = Vec::new();
        let dir = prepare(&root, &mut damaged).unwrap();
        assert_eq!(damaged, ["library.json"]);
        assert!(dir.is_dir());
        assert!(root.join("library.json").is_file() || root.join("library.damaged.json").is_file());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn rejects_ids_that_leave_the_folder() {
        assert!(valid_id("0f8c2c1e-7a6b-4f43-9d55-0b3c1d2e4f50"));
        assert!(!valid_id("../library"));
        assert!(!valid_id("a/b"));
        assert!(!valid_id(""));
    }
}
