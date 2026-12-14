use kube::config::Kubeconfig;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::PathBuf;

const COLORS: &[&str] = &["#ff4d4d", "#fb923c", "#f5c518", "#39ff8a", "#7dd3fc", "#c4b5fd"];

#[derive(Debug, Clone, Serialize)]
pub struct ClusterInfo {
    pub id: String,
    pub label: String,
    pub env: String,
    pub provider: String,
    pub region: String,
    pub context: String,
    pub color: String,
    /// App-level proxy override for this context (socks5:// or http://)
    pub proxy: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct AppConfig {
    #[serde(default)]
    kubeconfigs: Vec<String>,
    #[serde(default)]
    default_context: Option<String>,
    /// Per-context proxy URL (context name → socks5://host:port | http://host:port)
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    proxies: BTreeMap<String, String>,
}

fn config_path() -> Option<PathBuf> {
    if let Ok(path) = std::env::var("K11S_CONFIG") {
        return Some(PathBuf::from(path));
    }
    let home = std::env::var("HOME").ok()?;
    Some(PathBuf::from(home).join(".config").join("k11s").join("config.json"))
}

fn read_app_config() -> AppConfig {
    let path = match config_path() {
        Some(p) => p,
        None => return AppConfig::default(),
    };
    let content = match std::fs::read_to_string(&path) {
        Ok(c) => c,
        Err(_) => return AppConfig::default(),
    };
    serde_json::from_str(&content).unwrap_or(AppConfig::default())
}

fn write_app_config(config: &AppConfig) -> Result<(), String> {
    let config_path = config_path().ok_or("Cannot determine config path")?;
    if let Some(parent) = config_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Failed to create config dir: {e}"))?;
    }
    let json = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    std::fs::write(&config_path, json).map_err(|e| format!("Failed to write config: {e}"))?;
    Ok(())
}

fn context_names_from(path: &str) -> Result<Vec<String>, String> {
    let kc = Kubeconfig::read_from(path)
        .map_err(|e| format!("Failed to read {path}: {e}"))?;
    Ok(kc.contexts.iter().map(|c| c.name.clone()).collect())
}

fn existing_context_names() -> Vec<String> {
    load_merged_kubeconfig()
        .map(|kc| kc.contexts.iter().map(|c| c.name.clone()).collect())
        .unwrap_or_default()
}

pub(crate) fn load_merged_kubeconfig() -> Result<Kubeconfig, String> {
    let mut config = Kubeconfig::read().unwrap_or_default();

    let app_config = read_app_config();
    for path in &app_config.kubeconfigs {
        if let Ok(other) = Kubeconfig::read_from(path) {
            config = config
                .merge(other)
                .map_err(|e| format!("Failed to merge kubeconfig {path}: {e}"))?;
        }
    }

    Ok(config)
}

fn infer_env(name: &str) -> &'static str {
    let lower = name.to_lowercase();
    if lower.contains("prod") {
        "prod"
    } else if lower.contains("stag") {
        "staging"
    } else {
        "dev"
    }
}

fn infer_provider(context: &str) -> &'static str {
    if context.starts_with("arn:aws:eks:") {
        "eks"
    } else if context.starts_with("gke_") {
        "gke"
    } else if context.starts_with("kind-") || context.contains("kind") {
        "kind"
    } else if context.contains("aks") {
        "aks"
    } else {
        "k8s"
    }
}

fn infer_region(context: &str, provider: &str) -> String {
    match provider {
        "eks" => context
            .split(':')
            .nth(3)
            .unwrap_or("unknown")
            .to_string(),
        "gke" => context
            .split('_')
            .nth(2)
            .unwrap_or("unknown")
            .to_string(),
        "kind" => "local".to_string(),
        _ => "—".to_string(),
    }
}

fn add_validated_path(app_config: &mut AppConfig, path: &str) -> Result<(), String> {
    if app_config.kubeconfigs.iter().any(|p| p == path) {
        return Ok(());
    }

    let new_contexts = context_names_from(path);
    if let Ok(names) = new_contexts {
        let existing = existing_context_names();
        if let Some(dup) = names.iter().find(|n| existing.contains(n)) {
            eprintln!("Skipping {path}: context '{dup}' already exists");
            return Ok(());
        }
    }

    app_config.kubeconfigs.push(path.to_string());
    Ok(())
}

pub fn add_kubeconfig_paths(paths: &[String]) -> Result<Vec<ClusterInfo>, String> {
    let mut app_config = read_app_config();
    for path in paths {
        if let Err(e) = add_validated_path(&mut app_config, path) {
            eprintln!("Skipping {path}: {e}");
        }
    }
    write_app_config(&app_config)?;
    list_clusters()
}

pub fn add_kubeconfig_folder(folder: &str) -> Result<Vec<ClusterInfo>, String> {
    let dir = std::path::Path::new(folder);
    if !dir.is_dir() {
        return Err(format!("Not a directory: {folder}"));
    }

    let mut app_config = read_app_config();

    let mut entries: Vec<_> = std::fs::read_dir(dir)
        .map_err(|e| format!("Failed to read directory {folder}: {e}"))?
        .filter_map(|e| e.ok())
        .filter(|e| e.path().is_file())
        .collect();
    entries.sort_by_key(|e| e.file_name());

    for entry in &entries {
        let path_str = entry.path().to_string_lossy().to_string();
        if let Err(e) = add_validated_path(&mut app_config, &path_str) {
            eprintln!("Skipping {path_str}: {e}");
        }
    }

    write_app_config(&app_config)?;
    list_clusters()
}

pub fn list_kubeconfig_paths() -> Result<Vec<String>, String> {
    let config = read_app_config();
    let mut paths = config.kubeconfigs;

    // Include default kubeconfig path
    if let Some(home) = std::env::var("HOME").ok() {
        let default_path = std::path::PathBuf::from(&home).join(".kube").join("config");
        if default_path.exists() {
            let canonical = default_path.to_string_lossy().to_string();
            if !paths.contains(&canonical) {
                paths.insert(0, canonical);
            }
        }
    }

    // Include KUBECONFIG env var paths
    if let Ok(kc_env) = std::env::var("KUBECONFIG") {
        for part in kc_env.split(':') {
            let p = part.trim().to_string();
            if !p.is_empty() && !paths.contains(&p) {
                paths.push(p);
            }
        }
    }

    Ok(paths)
}

pub fn remove_kubeconfig_path(path: &str) -> Result<Vec<ClusterInfo>, String> {
    let mut config = read_app_config();
    config.kubeconfigs.retain(|p| p != path);
    write_app_config(&config)?;
    list_clusters()
}

/// Parse CLI args from the command line and apply them to the app config.
/// Called once at startup before the Tauri app initializes.
/// Currently handles `--kubeconfig <path>` and `--context <name>`.
pub fn apply_cli_args() {
    let args: Vec<String> = std::env::args().collect();
    let mut i = 1;
    while i < args.len() {
        let arg = &args[i];
        if arg == "--kubeconfig" || arg == "-k" {
            if i + 1 < args.len() {
                let path = args[i + 1].clone();
                let mut config = read_app_config();
                if !config.kubeconfigs.iter().any(|p| p == &path) {
                    if std::path::Path::new(&path).exists() {
                        config.kubeconfigs.push(path);
                        if let Err(e) = write_app_config(&config) {
                            eprintln!("Failed to save --kubeconfig path: {e}");
                        }
                    } else {
                        eprintln!("Warning: --kubeconfig path does not exist: {path}");
                    }
                }
                i += 2;
            } else {
                eprintln!("Warning: --kubeconfig requires a path argument");
                i += 1;
            }
        } else if arg == "--context" || arg == "-c" {
            if i + 1 < args.len() {
                let ctx = args[i + 1].clone();
                let mut config = read_app_config();
                config.default_context = Some(ctx);
                if let Err(e) = write_app_config(&config) {
                    eprintln!("Failed to save --context: {e}");
                }
                i += 2;
            } else {
                eprintln!("Warning: --context requires a context name argument");
                i += 1;
            }
        } else {
            i += 1;
        }
    }
}

pub fn get_default_context() -> Option<String> {
    let config = read_app_config();
    config.default_context
}

pub fn list_clusters() -> Result<Vec<ClusterInfo>, String> {
    let kc = load_merged_kubeconfig()?;
    let proxies = read_app_config().proxies;

    let clusters: Vec<ClusterInfo> = kc
        .contexts
        .iter()
        .enumerate()
        .map(|(i, ctx)| {
            let name = ctx.name.clone();
            let context = ctx
                .context
                .as_ref()
                .map(|c| c.cluster.clone())
                .unwrap_or_else(|| name.clone());
            let env = infer_env(&name).to_string();
            let provider = infer_provider(&context).to_string();
            let region = infer_region(&context, &provider);
            let color = COLORS[i % COLORS.len()].to_string();
            ClusterInfo {
                proxy: proxies.get(&name).cloned(),
                label: name.clone(),
                id: name,
                env,
                provider,
                region,
                context,
                color,
            }
        })
        .collect();

    Ok(clusters)
}

// ── Proxy ──────────────────────────────────────────────────────────────────

/// Validate and normalise a proxy URL. Supported: socks5://, http://.
fn normalize_proxy(url: &str) -> Result<String, String> {
    let url = url.trim();
    let uri: http::Uri = url.parse().map_err(|e| format!("Invalid proxy URL \"{url}\": {e}"))?;
    match uri.scheme_str() {
        Some("socks5") | Some("http") => {}
        Some(other) => return Err(format!("Unsupported proxy scheme \"{other}\" (use socks5:// or http://)")),
        None => return Err("Proxy URL needs a scheme, e.g. socks5://127.0.0.1:1080".to_string()),
    }
    if uri.host().map_or(true, str::is_empty) {
        return Err("Proxy URL needs a host".to_string());
    }
    if uri.port_u16().is_none() {
        return Err("Proxy URL needs a port, e.g. socks5://127.0.0.1:1080".to_string());
    }
    Ok(url.trim_end_matches('/').to_string())
}

/// App-level proxy configured for a context (None = use kubeconfig as-is).
pub(crate) fn proxy_for_context(context: &str) -> Option<String> {
    read_app_config().proxies.get(context).cloned()
}

/// Set (Some) or clear (None / empty) the proxy for a context.
pub fn set_cluster_proxy(context: &str, url: Option<String>) -> Result<Vec<ClusterInfo>, String> {
    let mut config = read_app_config();
    match url.as_deref().map(str::trim).filter(|u| !u.is_empty()) {
        Some(u) => {
            let norm = normalize_proxy(u)?;
            config.proxies.insert(context.to_string(), norm);
        }
        None => {
            config.proxies.remove(context);
        }
    }
    write_app_config(&config)?;
    list_clusters()
}

#[cfg(test)]
mod tests {
    use super::normalize_proxy;

    #[test]
    fn proxy_url_validation() {
        assert_eq!(normalize_proxy(" socks5://127.0.0.1:1080/ ").unwrap(), "socks5://127.0.0.1:1080");
        assert_eq!(normalize_proxy("http://proxy.local:3128").unwrap(), "http://proxy.local:3128");
        assert!(normalize_proxy("127.0.0.1:1080").is_err());
        assert!(normalize_proxy("socks5://127.0.0.1").is_err());
        assert!(normalize_proxy("https://proxy:443").is_err());
        assert!(normalize_proxy("socks4://h:1").is_err());
    }
}
