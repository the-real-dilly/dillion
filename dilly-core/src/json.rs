//! Minimal flat-JSON helpers used by the game protocols (no external crates).

pub fn json_esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 4);
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {}
            c => out.push(c),
        }
    }
    out
}

pub fn json_str(json: &str, key: &str) -> Option<String> {
    let needle = format!("\"{}\"", key);
    let idx = json.find(&needle)?;
    let rest = &json[idx + needle.len()..];
    let colon = rest.find(':')?;
    let val = rest[colon + 1..].trim_start();
    if !val.starts_with('"') {
        return None;
    }
    let mut out = String::new();
    let mut esc = false;
    for ch in val[1..].chars() {
        if esc {
            out.push(ch);
            esc = false;
        } else if ch == '\\' {
            esc = true;
        } else if ch == '"' {
            return Some(out);
        } else {
            out.push(ch);
        }
    }
    None
}

pub fn json_f64(json: &str, key: &str) -> Option<f64> {
    let needle = format!("\"{}\"", key);
    let idx = json.find(&needle)?;
    let rest = &json[idx + needle.len()..];
    let colon = rest.find(':')?;
    let val = rest[colon + 1..].trim_start();
    let end = val
        .find(|c: char| !matches!(c, '0'..='9' | '.' | '-' | '+' | 'e' | 'E'))
        .unwrap_or(val.len());
    val[..end].parse::<f64>().ok()
}

pub fn json_str_array(json: &str, key: &str) -> Option<Vec<String>> {
    let needle = format!("\"{}\"", key);
    let idx = json.find(&needle)?;
    let rest = &json[idx + needle.len()..];
    let colon = rest.find(':')?;
    let val = rest[colon + 1..].trim_start();
    if !val.starts_with('[') {
        return None;
    }
    let close = val.find(']')?;
    let inside = &val[1..close];
    let mut out = Vec::new();
    let mut in_str = false;
    let mut cur = String::new();
    for ch in inside.chars() {
        if ch == '"' {
            if in_str {
                out.push(cur.clone());
                cur.clear();
                in_str = false;
            } else {
                in_str = true;
            }
        } else if in_str {
            cur.push(ch);
        }
    }
    Some(out)
}

pub fn json_bool(json: &str, key: &str) -> Option<bool> {
    let needle = format!("\"{}\"", key);
    let idx = json.find(&needle)?;
    let rest = &json[idx + needle.len()..];
    let colon = rest.find(':')?;
    let val = rest[colon + 1..].trim_start();
    if val.starts_with("true") {
        Some(true)
    } else if val.starts_with("false") {
        Some(false)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_fields() {
        let j = r#"{"name":"Ace \"Q\"","hp": 42.5,"ok":true,"tags":["a","b"]}"#;
        assert_eq!(json_str(j, "name").as_deref(), Some("Ace \"Q\""));
        assert_eq!(json_f64(j, "hp"), Some(42.5));
        assert_eq!(json_bool(j, "ok"), Some(true));
        assert_eq!(json_str_array(j, "tags"), Some(vec!["a".into(), "b".into()]));
        assert_eq!(json_str(j, "missing"), None);
        assert_eq!(json_esc("a\"b\n"), "a\\\"b\\n");
    }
}
