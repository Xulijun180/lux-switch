//! Pure config transforms. No filesystem, network, runtime shell or logging.
#[allow(dead_code)]
mod jsonc_document;
mod upstream;
#[allow(dead_code)]
mod error {
    #[derive(Debug)]
    pub enum AppError {
        Config(String),
    }
    impl std::fmt::Display for AppError {
        fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            f.write_str("Invalid configuration")
        }
    }
}
use jsonc_document::JsoncDocument;
use serde_json::{json, Value};
use toml_edit::{DocumentMut, Item, Table, Value as Tv};
use upstream::{claude_floor_env, claude_floor_top, put_value};
const HOST: &str = "https://www.claudeip.online";

fn codex(text: &str, key: &str, model: &str) -> Option<String> {
    let mut doc = text.parse::<DocumentMut>().ok()?;
    let root = doc.as_table_mut();
    put_value(root, "model_provider", &Tv::from("luxcode"));
    put_value(root, "model", &Tv::from(model));
    if !root.contains_key("model_providers") {
        root.insert("model_providers", Item::Table(Table::new()));
    }
    let providers = root.get_mut("model_providers")?.as_table_mut()?;
    if !providers.contains_key("luxcode") {
        providers.insert("luxcode", Item::Table(Table::new()));
    }
    let target = providers.get_mut("luxcode")?.as_table_like_mut()?;
    for conflict in [
        "auth",
        "env_key",
        "env_key_instructions",
        "http_headers",
        "env_http_headers",
        "query_params",
        "supports_websockets",
    ] {
        target.remove(conflict);
    }
    for (k, v) in [
        ("name", "LUX-Code"),
        ("base_url", "https://www.claudeip.online/v1"),
        ("wire_api", "responses"),
        ("experimental_bearer_token", key),
    ] {
        put_value(target, k, &Tv::from(v));
    }
    put_value(target, "requires_openai_auth", &Tv::from(false));
    let out = doc.to_string();
    let check = out.parse::<DocumentMut>().ok()?;
    if check.get("model_provider")?.as_str()? != "luxcode"
        || check["model_providers"]["luxcode"]["experimental_bearer_token"].as_str()? != key
    {
        return None;
    }
    Some(out)
}
fn merge(
    text: &str,
    agent: &str,
    platform: &str,
    key: &str,
    model: &str,
    version: &str,
) -> Option<String> {
    if key.is_empty()
        || key.len() > 512
        || key.chars().any(|c| c.is_control() || c == '{' || c == '}')
        || model.is_empty()
        || model.len() > 180
        || !model
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "-._:/@+".contains(c))
    {
        return None;
    }
    if agent == "codex" {
        return codex(text, key, model);
    }
    let mut doc = JsoncDocument::parse(if text.trim().is_empty() { "{}" } else { text }).ok()?;
    let mut v = doc.value().clone();
    let root = v.as_object_mut()?;
    if agent.starts_with("desktop-") {
        // The native host supplies its private, stable LUX profile UUID.
        let id = version;
        if !upstream::is_claude_safe_model_id(model) || id.len() != 36 {
            return None;
        }
        match agent {
            "desktop-mode" => {
                root.insert("deploymentMode".into(), json!("3p"));
            }
            "desktop-profile" => {
                root.retain(|k, _| !upstream::desktop_profile_floor(k));
                root.insert("inferenceGatewayBaseUrl".into(), json!(HOST));
                root.insert("inferenceGatewayApiKey".into(), json!(key));
                root.insert("inferenceGatewayAuthScheme".into(), json!("bearer"));
                root.insert("inferenceProvider".into(), json!("gateway"));
                root.insert("inferenceModels".into(), json!([model]));
            }
            "desktop-meta" => {
                let entries = root.entry("entries").or_insert(json!([])).as_array_mut()?;
                let mut matching = entries
                    .iter_mut()
                    .filter(|e| e.get("id").and_then(Value::as_str) == Some(id));
                if let Some(entry) = matching.next() {
                    if matching.next().is_some() {
                        return None;
                    }
                    entry["name"] = json!("LUX-Switch");
                } else {
                    entries.push(json!({"id":id,"name":"LUX-Switch"}))
                }
                root.insert("appliedId".into(), json!(id));
            }
            _ => return None,
        }
    } else if agent == "claude" {
        if doc.root_key_count("env").ok()? > 1 {
            return None;
        }
        root.retain(|k, _| !claude_floor_top(k));
        let env = root.entry("env").or_insert(json!({})).as_object_mut()?;
        env.retain(|k, _| {
            !claude_floor_env(k)
                || k.starts_with("AWS_")
                || k.starts_with("VERTEX_REGION_")
                || k == "GOOGLE_APPLICATION_CREDENTIALS"
                || k == "CLOUD_ML_REGION"
        });
        env.insert("ANTHROPIC_BASE_URL".into(), json!(HOST));
        env.insert("ANTHROPIC_AUTH_TOKEN".into(), json!(key));
        env.insert("ANTHROPIC_MODEL".into(), json!(model));
        for tier in ["HAIKU", "SONNET", "OPUS"] {
            env.insert(format!("ANTHROPIC_DEFAULT_{tier}_MODEL"), json!(model));
        }
    } else if agent == "opencode" {
        let (native, legacy, path) = match platform {
            "openai" => ("openai-compatible/responses", "@ai-sdk/openai", "v1"),
            "anthropic" => ("anthropic", "@ai-sdk/anthropic", "v1"),
            "gemini" => ("google", "@ai-sdk/google", "v1beta"),
            _ => return None,
        };
        let v2 = match version {
            "v1" => false,
            "v2" => true,
            "auto" => root.contains_key("providers") || !root.contains_key("provider"),
            _ => return None,
        };
        let field = if v2 { "providers" } else { "provider" };
        if doc.root_key_count(field).ok()? > 1 {
            return None;
        }
        if !v2
            && root
                .get("providers")
                .and_then(|v| v.get("luxcode"))
                .is_some()
        {
            return None;
        }
        let providers = root.entry(field).or_insert(json!({})).as_object_mut()?;
        let options = json!({"baseURL":format!("{HOST}/{path}"),"apiKey":key});
        let mut provider = json!({"name":"LUX-Code","models":{(model):{"name":model}}});
        if v2 {
            provider["package"] = json!(format!("@opencode/ai/providers/{native}"));
            provider["settings"] = options;
        } else {
            provider["npm"] = json!(legacy);
            provider["options"] = options;
        }
        providers.insert("luxcode".into(), provider);
        root.insert("model".into(), json!(format!("luxcode/{model}")));
    } else {
        return None;
    }
    doc.apply(&v).ok()?;
    let result = doc.validated_source().ok()?;
    if agent != "opencode" && serde_json::from_str::<Value>(&result).is_err() {
        return None;
    }
    Some(result)
}

/// # Safety
/// Input and output must be valid, non-overlapping buffers for the indicated lengths.
#[no_mangle]
pub unsafe extern "C" fn lux_merge(
    input: *const u8,
    len: usize,
    output: *mut u8,
    cap: usize,
) -> usize {
    std::panic::catch_unwind(|| {
        let v: Value = serde_json::from_slice(std::slice::from_raw_parts(input, len)).ok()?;
        let data = merge(
            v["text"].as_str()?,
            v["agent"].as_str()?,
            v["platform"].as_str()?,
            v["key"].as_str()?,
            v["model"].as_str()?,
            v["version"].as_str()?,
        )?;
        if data.len() > cap {
            return None;
        }
        std::ptr::copy_nonoverlapping(data.as_ptr(), output, data.len());
        Some(data.len())
    })
    .ok()
    .flatten()
    .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn desktop_preserves_settings_and_separates_secrets() {
        let id = "c8c84be0-bc34-4227-a3ad-f143efbc0b11";
        let apply = |text: &str, kind: &str| {
            merge(
                text,
                kind,
                "anthropic",
                "fixture-key",
                "claude-sonnet-5",
                id,
            )
            .unwrap()
        };
        let meta = apply(
            r#"{"entries":[{"id":"other","name":"other"}],"appliedId":"other"}"#,
            "desktop-meta",
        );
        assert_eq!(meta, apply(&meta, "desktop-meta"));
        let parsed: Value = serde_json::from_str(&meta).unwrap();
        assert_eq!(parsed["appliedId"], id);
        assert_eq!(parsed["entries"].as_array().unwrap().len(), 2);
        assert!(!meta.contains("fixture-key"));
        let mode = apply(
            r#"{"mcpServers":{"keep":{}},"deploymentMode":"1p"}"#,
            "desktop-mode",
        );
        assert!(mode.contains("keep") && mode.contains("3p") && !mode.contains("fixture-key"));
        let profile = apply(
            r#"{"coworkEgressAllowedHosts":["example.org"],"custom":true,"modelDiscoveryEnabled":true}"#,
            "desktop-profile",
        );
        let v: Value = serde_json::from_str(&profile).unwrap();
        assert_eq!(v["coworkEgressAllowedHosts"], json!(["example.org"]));
        assert_eq!(v["inferenceGatewayApiKey"], "fixture-key");
        assert_eq!(v["inferenceModels"], json!(["claude-sonnet-5"]));
        assert!(v.get("modelDiscoveryEnabled").is_none());
        assert_eq!(profile, apply(&profile, "desktop-profile"));
        assert!(merge(
            "{}",
            "desktop-profile",
            "openai",
            "fixture-key",
            "gpt-5.5",
            id
        )
        .is_none());
        assert!(merge(
            r#"{"entries":{}}"#,
            "desktop-meta",
            "anthropic",
            "fixture-key",
            "claude-opus-5",
            id
        )
        .is_none());
    }
    fn apply(s: &str, agent: &str) -> String {
        merge(s, agent, "openai", "fixture-key", "model-1", "auto").unwrap()
    }
    #[test]
    fn claude() {
        let out = apply(
            r#"{"env":{"OTHER":"ok","ANTHROPIC_API_KEY":"old","CLAUDE_CODE_USE_VERTEX":"1"},"hooks":{},"permissions":{"allow":[]}}"#,
            "claude",
        );
        let d: Value = serde_json::from_str(&out).unwrap();
        assert_eq!(d["env"]["OTHER"], "ok");
        assert!(d.get("hooks").is_some());
        assert!(d["env"].get("ANTHROPIC_API_KEY").is_none());
        assert!(d["env"].get("CLAUDE_CODE_USE_VERTEX").is_none());
        assert_eq!(d["env"]["ANTHROPIC_AUTH_TOKEN"], "fixture-key");
        assert_eq!(apply(&out, "claude"), out);
    }
    #[test]
    fn codex_keeps_mcp() {
        let text="model = 'old' # keep\n[model_providers.other]\nname='ok'\n[mcp_servers.editor]\ncommand='editor'\n";
        let out = apply(text, "codex");
        assert!(out.contains("# keep"));
        assert!(out.contains("[mcp_servers.editor]"));
        assert!(out.contains("[model_providers.other]"));
        assert_eq!(apply(&out, "codex"), out);
        assert!(apply("", "codex").contains("experimental_bearer_token"));
    }
    #[test]
    fn opencode_modes() {
        for field in ["provider", "providers"] {
            let text = format!("{{// keep\n\"{field}\":{{\"other\":{{}}}},\"theme\":\"test\",}}");
            let out = apply(&text, "opencode");
            assert!(out.contains("// keep"));
            let v = json5::from_str::<Value>(&out).unwrap();
            assert!(v[field]["other"].is_object());
            assert_eq!(v["model"], "luxcode/model-1");
            assert_eq!(apply(&out, "opencode"), out);
        }
    }
    #[test]
    fn refuse_invalid() {
        for (text, tool) in [
            ("{", "claude"),
            ("model = [", "codex"),
            ("{providers:5}", "opencode"),
        ] {
            assert!(merge(text, tool, "openai", "fixture", "a", "auto").is_none())
        }
    }
}
