use crate::kube;

#[tauri::command]
pub(crate) async fn exec_pod_shell(
    app: tauri::AppHandle,
    context: Option<String>,
    namespace: String,
    pod: String,
    container: Option<String>,
    cols: Option<u16>,
    rows: Option<u16>,
) -> Result<String, String> {
    kube::exec_pod_shell(context, namespace, pod, container, cols, rows, app).await
}

#[tauri::command]
pub(crate) async fn exec_pod_stdin(
    session_id: String,
    data: String,
) -> Result<(), String> {
    kube::exec_pod_stdin(session_id, data).await
}

#[tauri::command]
pub(crate) async fn exec_pod_resize(
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    kube::exec_pod_resize(session_id, cols, rows).await
}

#[tauri::command]
pub(crate) async fn exec_pod_stop(
    session_id: String,
) -> Result<(), String> {
    kube::exec_pod_stop(session_id).await
}
