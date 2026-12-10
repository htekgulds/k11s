use std::collections::HashMap;
use std::pin::Pin;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::OnceLock;

use base64::Engine;
use futures::channel::mpsc::Sender;
use futures::SinkExt;
use k8s_openapi::api::core::v1::Pod;
use kube::api::{Api, AttachParams, AttachedProcess, TerminalSize};
use tauri::Emitter;
use tokio::io::{AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::sync::Mutex;

use super::client::make_client;

type ShellStdin = Pin<Box<dyn AsyncWrite + Send>>;

struct ShellSession {
    stdin: ShellStdin,
    resize: Option<Sender<TerminalSize>>,
    process: AttachedProcess,
}

static NEXT_SHELL_ID: AtomicU64 = AtomicU64::new(1);

fn shell_sessions() -> &'static Mutex<HashMap<String, ShellSession>> {
    static SESSIONS: OnceLock<Mutex<HashMap<String, ShellSession>>> = OnceLock::new();
    SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn emit(app: &tauri::AppHandle, session_id: &str, kind: &str, data: Option<String>) {
    let _ = app.emit(
        "shell-output",
        serde_json::json!({ "session_id": session_id, "type": kind, "data": data }),
    );
}

/// Start an interactive TTY shell in a pod container via the Kubernetes exec
/// API (WebSocket). Output is streamed as base64-encoded raw bytes in
/// "shell-output" events (`type: "data"`), followed by `type: "exit"`.
pub(crate) async fn exec_pod_shell(
    context: Option<String>,
    namespace: String,
    pod: String,
    container: Option<String>,
    cols: Option<u16>,
    rows: Option<u16>,
    app_handle: tauri::AppHandle,
) -> Result<String, String> {
    let client = make_client(context).await?;
    let pods: Api<Pod> = Api::namespaced(client, &namespace);

    // With a TTY, stderr is merged into stdout (the API rejects both).
    let mut params = AttachParams::interactive_tty();
    if let Some(c) = container {
        params = params.container(c);
    }

    // Prefer bash, fall back to sh
    let command = [
        "sh",
        "-c",
        "export TERM=xterm-256color; if command -v bash >/dev/null 2>&1; then exec bash; else exec sh; fi",
    ];
    let mut process = pods
        .exec(&pod, command, &params)
        .await
        .map_err(|e| format!("Failed to exec into {namespace}/{pod}: {e}"))?;

    let stdin = process.stdin().ok_or("Failed to capture stdin")?;
    let mut stdout = process.stdout().ok_or("Failed to capture stdout")?;
    let mut resize = process.terminal_size();

    if let (Some(tx), Some(width), Some(height)) = (resize.as_mut(), cols, rows) {
        let _ = tx.send(TerminalSize { width, height }).await;
    }

    let session_id = format!("shell-{}", NEXT_SHELL_ID.fetch_add(1, Ordering::Relaxed));

    // Register before the reader starts so an immediate exit can clean up.
    shell_sessions().lock().await.insert(
        session_id.clone(),
        ShellSession { stdin: Box::pin(stdin), resize, process },
    );

    let sid = session_id.clone();
    tokio::spawn(async move {
        let b64 = base64::engine::general_purpose::STANDARD;
        let mut buf = vec![0u8; 16 * 1024];
        loop {
            match stdout.read(&mut buf).await {
                Ok(0) | Err(_) => break,
                Ok(n) => emit(&app_handle, &sid, "data", Some(b64.encode(&buf[..n]))),
            }
        }
        shell_sessions().lock().await.remove(&sid);
        emit(&app_handle, &sid, "exit", None);
    });

    Ok(session_id)
}

/// Write raw input (keystrokes / pasted text) to the shell's stdin.
pub(crate) async fn exec_pod_stdin(session_id: String, data: String) -> Result<(), String> {
    let mut sessions = shell_sessions().lock().await;
    let session = sessions
        .get_mut(&session_id)
        .ok_or_else(|| "Shell session not found".to_string())?;
    session
        .stdin
        .write_all(data.as_bytes())
        .await
        .map_err(|e| format!("Failed to write stdin: {e}"))?;
    session
        .stdin
        .flush()
        .await
        .map_err(|e| format!("Failed to flush stdin: {e}"))?;
    Ok(())
}

/// Propagate a terminal resize to the remote TTY.
pub(crate) async fn exec_pod_resize(session_id: String, cols: u16, rows: u16) -> Result<(), String> {
    let mut sessions = shell_sessions().lock().await;
    let session = sessions
        .get_mut(&session_id)
        .ok_or_else(|| "Shell session not found".to_string())?;
    if let Some(tx) = session.resize.as_mut() {
        tx.send(TerminalSize { width: cols, height: rows })
            .await
            .map_err(|e| format!("Failed to resize terminal: {e}"))?;
    }
    Ok(())
}

/// Terminate a shell session: close stdin and abort the exec connection.
pub(crate) async fn exec_pod_stop(session_id: String) -> Result<(), String> {
    let session = shell_sessions().lock().await.remove(&session_id);
    match session {
        Some(mut s) => {
            let _ = s.stdin.shutdown().await;
            s.process.abort();
            Ok(())
        }
        None => Err("Session not found".to_string()),
    }
}
