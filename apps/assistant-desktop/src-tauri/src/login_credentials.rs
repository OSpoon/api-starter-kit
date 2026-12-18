use keyring::{Entry, Error as KeyringError};
use serde::{Deserialize, Serialize};

const SERVICE: &str = "com.osp.assistant-desktop";
const ACCOUNT: &str = "remembered-login";

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct StoredCredentials {
    origin: String,
    email: String,
    password: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginCredentials {
    email: String,
    password: String,
}

fn entry() -> Result<Entry, String> {
    Entry::new(SERVICE, ACCOUNT).map_err(|error| error.to_string())
}

fn validate_window(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err("仅主窗口可以访问记忆的登录信息".into())
    }
}

fn validate_origin(origin: &str) -> Result<(), String> {
    if origin.is_empty() || origin.len() > 2048 || origin.trim() != origin {
        Err("无效的服务端地址".into())
    } else {
        Ok(())
    }
}

#[tauri::command]
pub async fn load_remembered_login(
    window: tauri::WebviewWindow,
    origin: String,
) -> Result<Option<LoginCredentials>, String> {
    validate_window(&window)?;
    validate_origin(&origin)?;

    tauri::async_runtime::spawn_blocking(move || {
        let saved = match entry()?.get_password() {
            Ok(saved) => saved,
            Err(KeyringError::NoEntry) => return Ok(None),
            Err(error) => return Err(error.to_string()),
        };
        let saved: StoredCredentials =
            serde_json::from_str(&saved).map_err(|error| error.to_string())?;

        Ok((saved.origin == origin).then_some(LoginCredentials {
            email: saved.email,
            password: saved.password,
        }))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn save_remembered_login(
    window: tauri::WebviewWindow,
    origin: String,
    email: String,
    password: String,
) -> Result<(), String> {
    validate_window(&window)?;
    validate_origin(&origin)?;
    if email.is_empty() || password.is_empty() {
        return Err("账号和密码不能为空".into());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let saved = serde_json::to_string(&StoredCredentials {
            origin,
            email,
            password,
        })
        .map_err(|error| error.to_string())?;
        entry()?
            .set_password(&saved)
            .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn clear_remembered_login(
    window: tauri::WebviewWindow,
    origin: String,
) -> Result<(), String> {
    validate_window(&window)?;
    validate_origin(&origin)?;

    tauri::async_runtime::spawn_blocking(move || {
        let entry = entry()?;
        let saved = match entry.get_password() {
            Ok(saved) => saved,
            Err(KeyringError::NoEntry) => return Ok(()),
            Err(error) => return Err(error.to_string()),
        };
        let saved: StoredCredentials =
            serde_json::from_str(&saved).map_err(|error| error.to_string())?;
        if saved.origin != origin {
            return Ok(());
        }

        match entry.delete_credential() {
            Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
            Err(error) => Err(error.to_string()),
        }
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::{validate_origin, StoredCredentials};

    #[test]
    fn validate_origin_accepts_clean_origins_and_rejects_invalid_inputs() {
        assert!(validate_origin("https://assistant.example.com").is_ok());
        assert!(validate_origin("http://localhost:13333").is_ok());
        assert!(validate_origin("").is_err());
        assert!(validate_origin(" https://assistant.example.com").is_err());
        assert!(validate_origin("https://assistant.example.com ").is_err());
        assert!(validate_origin(&"a".repeat(2049)).is_err());
    }

    #[test]
    fn stored_credentials_roundtrip_preserves_fields() {
        let original = StoredCredentials {
            origin: "https://assistant.example.com".into(),
            email: "admin@example.com".into(),
            password: "secret-password".into(),
        };
        let encoded = serde_json::to_string(&original).expect("serialize credentials");
        let decoded: StoredCredentials =
            serde_json::from_str(&encoded).expect("deserialize credentials");

        assert_eq!(decoded.origin, original.origin);
        assert_eq!(decoded.email, original.email);
        assert_eq!(decoded.password, original.password);
    }
}
