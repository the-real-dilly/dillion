//! Dilly Exchange state persistence (zero dependencies).
//!
//! The market used to live only in memory, so a restart wiped prices, candles,
//! player IPOs, DillyCast markets and the leaderboard. Every `DX_SAVE_INTERVAL_SECS`
//! (default 5 s) the exchange now writes a snapshot, and restores it on start:
//!   * DATABASE_URL set  -> PostgreSQL table `dx_state` (one row, id = 1)
//!   * else DX_STATE_FILE -> a local file (atomic write via temp file + rename)
//!   * neither            -> memory only, as before
//!   DX_STATE_STORE=postgres|file|none forces one of these.
//!
//! Snapshot format: one record per line, tab-separated, `\t` `\n` `\\` escaped.
//! The first line is `DXSNAP <version> <unix secs>`; unknown record types are skipped
//! so older servers can read newer snapshots.

use crate::ha::{pg_escape, HaContext};
use std::env;
use std::fs;
use std::path::PathBuf;

pub const VERSION: u32 = 1;

pub fn esc(s: &str) -> String {
    let mut o = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '\\' => o.push_str("\\\\"),
            '\t' => o.push_str("\\t"),
            '\n' => o.push_str("\\n"),
            '\r' => o.push_str("\\r"),
            _ => o.push(c),
        }
    }
    o
}

pub fn unesc(s: &str) -> String {
    let mut o = String::with_capacity(s.len());
    let mut it = s.chars();
    while let Some(c) = it.next() {
        if c == '\\' {
            match it.next() {
                Some('t') => o.push('\t'),
                Some('n') => o.push('\n'),
                Some('r') => o.push('\r'),
                Some(x) => o.push(x),
                None => {}
            }
        } else {
            o.push(c);
        }
    }
    o
}

/// Builds one snapshot line.
pub struct Line(String);

impl Line {
    pub fn new(kind: &str) -> Self {
        Line(kind.to_string())
    }
    pub fn s(mut self, v: &str) -> Self {
        self.0.push('\t');
        self.0.push_str(&esc(v));
        self
    }
    /// f64 with Rust's shortest round-trip formatting (exact on reload).
    pub fn f(mut self, v: f64) -> Self {
        self.0.push('\t');
        self.0.push_str(&format!("{:?}", if v.is_finite() { v } else { 0.0 }));
        self
    }
    pub fn u(mut self, v: u64) -> Self {
        self.0.push('\t');
        self.0.push_str(&v.to_string());
        self
    }
    pub fn b(self, v: bool) -> Self {
        self.u(v as u64)
    }
    pub fn end(self, out: &mut String) {
        out.push_str(&self.0);
        out.push('\n');
    }
}

/// Reads the fields of one snapshot line.
pub struct Fields {
    v: Vec<String>,
    i: usize,
}

impl Fields {
    pub fn parse(line: &str) -> (String, Fields) {
        let mut parts = line.split('\t').map(unesc);
        let kind = parts.next().unwrap_or_default();
        (kind, Fields { v: parts.collect(), i: 0 })
    }
    pub fn s(&mut self) -> String {
        let r = self.v.get(self.i).cloned().unwrap_or_default();
        self.i += 1;
        r
    }
    pub fn f(&mut self) -> f64 {
        self.s().parse::<f64>().ok().filter(|v| v.is_finite()).unwrap_or(0.0)
    }
    pub fn u(&mut self) -> u64 {
        self.s().parse().unwrap_or(0)
    }
    pub fn b(&mut self) -> bool {
        self.u() != 0
    }
    pub fn len(&self) -> usize {
        self.v.len()
    }
}

pub enum Store {
    Postgres(HaContext),
    File(PathBuf),
    None,
}

impl Store {
    pub fn from_env(ha: &HaContext) -> Store {
        // DX_STATE_STORE=postgres|file|none overrides the automatic choice below.
        let file = || env::var("DX_STATE_FILE").ok().map(|p| p.trim().to_string()).filter(|p| !p.is_empty());
        match env::var("DX_STATE_STORE").unwrap_or_default().trim().to_ascii_lowercase().as_str() {
            "none" | "memory" => return Store::None,
            "file" => {
                return Store::File(PathBuf::from(file().unwrap_or_else(|| "dx-state.dxsnap".into())));
            }
            _ => {}
        }
        if env::var("DATABASE_URL").map(|v| !v.trim().is_empty()).unwrap_or(false) {
            return Store::Postgres(ha.clone());
        }
        if let Ok(p) = env::var("DX_STATE_FILE") {
            if !p.trim().is_empty() {
                return Store::File(PathBuf::from(p.trim()));
            }
        }
        Store::None
    }

    pub fn describe(&self) -> String {
        match self {
            Store::Postgres(_) => "postgres (table dx_state)".into(),
            Store::File(p) => format!("file {}", p.display()),
            Store::None => "memory only (set DATABASE_URL or DX_STATE_FILE to keep state across restarts)".into(),
        }
    }

    pub fn enabled(&self) -> bool {
        !matches!(self, Store::None)
    }

    /// Ok(None) = nothing saved yet. Err = the store could not be read (e.g. database down);
    /// callers must not save over a store they could not read.
    pub fn load(&self) -> Result<Option<String>, String> {
        match self {
            Store::Postgres(ha) => {
                ha.pg_exec(
                    "CREATE TABLE IF NOT EXISTS dx_state (\
                        id INTEGER PRIMARY KEY,\
                        version INTEGER NOT NULL,\
                        saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\
                        body TEXT NOT NULL\
                     );",
                )?;
                let rows = ha.pg_query("SELECT body FROM dx_state WHERE id = 1;")?;
                Ok(rows.into_iter().next().and_then(|r| r.into_iter().next()))
            }
            Store::File(p) => match fs::read_to_string(p) {
                Ok(s) => Ok(Some(s)),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
                Err(e) => Err(e.to_string()),
            },
            Store::None => Ok(None),
        }
    }

    pub fn save(&self, body: &str) -> Result<(), String> {
        match self {
            Store::Postgres(ha) => ha.pg_exec(&format!(
                "INSERT INTO dx_state (id, version, saved_at, body) VALUES (1, {}, NOW(), '{}') \
                 ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version, saved_at = NOW(), body = EXCLUDED.body;",
                VERSION,
                pg_escape(body)
            )),
            Store::File(p) => {
                let tmp = p.with_extension("tmp");
                if let Some(dir) = p.parent() {
                    let _ = fs::create_dir_all(dir);
                }
                fs::write(&tmp, body).map_err(|e| e.to_string())?;
                fs::rename(&tmp, p).map_err(|e| e.to_string())
            }
            Store::None => Ok(()),
        }
    }
}

pub fn save_interval_secs() -> u64 {
    env::var("DX_SAVE_INTERVAL_SECS").ok().and_then(|v| v.parse().ok()).filter(|v| *v >= 1).unwrap_or(5)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escaping_roundtrips() {
        let nasty = "tab\there\nnew\\line\r'quote' \"dq\" ünïcode 🥒";
        assert_eq!(unesc(&esc(nasty)), nasty);
        let mut out = String::new();
        Line::new("X").s(nasty).f(0.1 + 0.2).u(42).b(true).end(&mut out);
        let (k, mut f) = Fields::parse(out.trim_end_matches('\n'));
        assert_eq!(k, "X");
        assert_eq!(f.s(), nasty);
        assert_eq!(f.f(), 0.1 + 0.2);
        assert_eq!(f.u(), 42);
        assert!(f.b());
        assert_eq!(f.s(), "", "missing fields read as empty");
    }

    #[test]
    fn file_store_atomic_roundtrip() {
        let dir = env::temp_dir().join(format!("dx-persist-test-{}", std::process::id()));
        let p = dir.join("state.dxsnap");
        let st = Store::File(p.clone());
        st.save("DXSNAP\t1\t0\nMETA\t1\n").unwrap();
        assert_eq!(st.load().unwrap().unwrap(), "DXSNAP\t1\t0\nMETA\t1\n");
        assert!(!p.with_extension("tmp").exists());
        assert!(Store::File(dir.join("missing")).load().unwrap().is_none());
        let _ = fs::remove_dir_all(dir);
    }
}
