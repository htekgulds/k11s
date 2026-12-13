use std::time::Duration;

use serde::Serialize;

use crate::kube::client::make_client;

/// Hard cap on a single log snapshot, regardless of `tail_lines`.
const MAX_LOG_BYTES: i64 = 8 * 1024 * 1024;
/// Stream batching: flush at most every FLUSH_INTERVAL or every FLUSH_LINES lines.
const FLUSH_INTERVAL: Duration = Duration::from_millis(100);
const FLUSH_LINES: usize = 500;

#[derive(Debug, Clone, Serialize)]
pub(crate) struct PodLogsResponse {
    pub logs: String,
}

/// Fetch a log snapshot. `tail_lines: None` means "all" (still capped by
/// MAX_LOG_BYTES).
pub(crate) async fn get_pod_logs(
    context: Option<String>,
    name: String,
    namespace: String,
    previous: bool,
    container: Option<String>,
    tail_lines: Option<i64>,
) -> Result<PodLogsResponse, String> {
    let client = make_client(context).await?;
    let pods: kube::Api<k8s_openapi::api::core::v1::Pod> = kube::Api::namespaced(client, &namespace);
    let lp = kube::api::LogParams {
        previous,
        container,
        tail_lines,
        limit_bytes: Some(MAX_LOG_BYTES),
        ..Default::default()
    };
    let logs = pods
        .logs(&name, &lp)
        .await
        .map_err(|e| format!("Failed to get logs: {e}"))?;
    Ok(PodLogsResponse { logs })
}

#[derive(Debug, Clone, Serialize)]
pub(crate) struct LogStreamEventPayload {
    pub name: String,
    pub namespace: String,
    pub lines: Vec<String>,
    pub error: Option<String>,
}

fn emit_batch(
    app: &tauri::AppHandle,
    name: &str,
    namespace: &str,
    lines: Vec<String>,
    error: Option<String>,
) {
    use tauri::Emitter;
    let _ = app.emit(
        "log-line",
        LogStreamEventPayload { name: name.to_string(), namespace: namespace.to_string(), lines, error },
    );
}

/// Follow pod logs, emitting batched "log-line" events. `tail_lines` controls
/// how much history is replayed first (`Some(0)` = only new lines).
#[allow(clippy::too_many_arguments)]
pub(crate) async fn stream_pod_logs(
    app: tauri::AppHandle,
    context: Option<String>,
    name: String,
    namespace: String,
    previous: bool,
    container: Option<String>,
    tail_lines: Option<i64>,
    cancel: tokio_util::sync::CancellationToken,
) {
    use futures::{AsyncBufReadExt, StreamExt};

    let client = match make_client(context).await {
        Ok(c) => c,
        Err(e) => return emit_batch(&app, &name, &namespace, vec![], Some(e)),
    };

    let pods: kube::Api<k8s_openapi::api::core::v1::Pod> = kube::Api::namespaced(client, &namespace);
    let lp = kube::api::LogParams {
        follow: true,
        previous,
        container,
        tail_lines,
        ..Default::default()
    };

    let mut lines = match pods.log_stream(&name, &lp).await {
        Ok(s) => s.lines(),
        Err(e) => {
            let msg = format!("Failed to start log stream: {e}");
            return emit_batch(&app, &name, &namespace, vec![], Some(msg));
        }
    };

    let mut batch: Vec<String> = Vec::new();
    let mut tick = tokio::time::interval(FLUSH_INTERVAL);
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);

    let mut error = None;
    loop {
        tokio::select! {
            _ = cancel.cancelled() => break,
            _ = tick.tick() => {
                if !batch.is_empty() {
                    emit_batch(&app, &name, &namespace, std::mem::take(&mut batch), None);
                }
            }
            next = lines.next() => match next {
                Some(Ok(line)) => {
                    batch.push(line);
                    if batch.len() >= FLUSH_LINES {
                        emit_batch(&app, &name, &namespace, std::mem::take(&mut batch), None);
                    }
                }
                Some(Err(e)) => {
                    error = Some(format!("Stream error: {e}"));
                    break;
                }
                None => break,
            }
        }
    }

    if !batch.is_empty() || error.is_some() {
        emit_batch(&app, &name, &namespace, batch, error);
    }
}
