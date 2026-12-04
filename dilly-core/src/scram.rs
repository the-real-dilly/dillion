//! SCRAM-SHA-256 client (RFC 5802 / RFC 7677) for PostgreSQL password authentication.
//!
//! PostgreSQL answers with SCRAM whenever the role's password is stored as a SCRAM verifier
//! (`password_encryption = scram-sha-256`, the PostgreSQL default), even under an `md5` line in
//! pg_hba.conf. Before this module the std-only client knew only cleartext and MD5 and failed with
//! "Unsupported PG auth type 10".
//!
//! The primitives (SHA-256, HMAC-SHA-256, PBKDF2) come from the RustCrypto crates; this file
//! only does the SCRAM message flow. No channel binding: the connection is plain TCP
//! (container-to-container on one host), so the client sends the "n,," GS2 header.

use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};

type HmacSha256 = Hmac<Sha256>;

pub const MECHANISM: &str = "SCRAM-SHA-256";

/// Refuse absurd iteration counts from the server (CPU exhaustion); PostgreSQL uses 4096.
const MAX_ITERATIONS: u32 = 1_000_000;

pub struct ScramClient {
    client_nonce: String,
    client_first_bare: String,
    expected_server_signature: Option<[u8; 32]>,
}

impl ScramClient {
    /// `client_nonce` must be unpredictable printable ASCII without ','; see [`random_nonce`].
    pub fn new(client_nonce: String) -> Self {
        // PostgreSQL ignores the SCRAM user name (it uses the startup message's user), so send it empty.
        let client_first_bare = format!("n=,r={}", client_nonce);
        ScramClient { client_nonce, client_first_bare, expected_server_signature: None }
    }

    /// client-first-message: GS2 header "n,," (no channel binding) + bare part.
    pub fn client_first(&self) -> String {
        format!("n,,{}", self.client_first_bare)
    }

    /// Takes server-first-message, returns client-final-message (with the proof).
    pub fn client_final(&mut self, password: &str, server_first: &str) -> Result<String, String> {
        let (mut nonce, mut salt_b64, mut iters) = (None, None, None);
        for part in server_first.split(',') {
            if let Some(v) = part.strip_prefix("r=") {
                nonce = Some(v);
            } else if let Some(v) = part.strip_prefix("s=") {
                salt_b64 = Some(v);
            } else if let Some(v) = part.strip_prefix("i=") {
                iters = v.parse::<u32>().ok();
            } else if part.starts_with("m=") {
                return Err("SCRAM: unsupported mandatory extension".into());
            }
        }
        let nonce = nonce.ok_or("SCRAM: server nonce missing")?;
        if !nonce.starts_with(&self.client_nonce) || nonce.len() <= self.client_nonce.len() {
            return Err("SCRAM: server nonce does not extend the client nonce".into());
        }
        let salt = base64_decode(salt_b64.ok_or("SCRAM: salt missing")?).ok_or("SCRAM: bad salt")?;
        let iters = iters.filter(|i| (1..=MAX_ITERATIONS).contains(i)).ok_or("SCRAM: bad iteration count")?;

        let mut salted = [0u8; 32];
        pbkdf2::pbkdf2_hmac::<Sha256>(password.as_bytes(), &salt, iters, &mut salted);
        let client_key = hmac(&salted, b"Client Key");
        let stored_key: [u8; 32] = Sha256::digest(client_key).into();

        let without_proof = format!("c=biws,r={}", nonce); // biws = base64("n,,")
        let auth_message = format!("{},{},{}", self.client_first_bare, server_first, without_proof);
        let client_signature = hmac(&stored_key, auth_message.as_bytes());
        let mut proof = [0u8; 32];
        for i in 0..32 {
            proof[i] = client_key[i] ^ client_signature[i];
        }
        let server_key = hmac(&salted, b"Server Key");
        self.expected_server_signature = Some(hmac(&server_key, auth_message.as_bytes()));
        Ok(format!("{},p={}", without_proof, base64_encode(&proof)))
    }

    /// Checks server-final-message, proving the server also knows the password verifier.
    pub fn verify_server_final(&self, server_final: &str) -> Result<(), String> {
        if let Some(e) = server_final.strip_prefix("e=") {
            return Err(format!("SCRAM: server error {}", e));
        }
        let v = server_final
            .split(',')
            .find_map(|p| p.strip_prefix("v="))
            .ok_or("SCRAM: server signature missing")?;
        let got = base64_decode(v).ok_or("SCRAM: bad server signature")?;
        let want = self.expected_server_signature.ok_or("SCRAM: out of order")?;
        let same = got.len() == want.len() && got.iter().zip(want.iter()).fold(0u8, |acc, (a, b)| acc | (a ^ b)) == 0;
        if same {
            Ok(())
        } else {
            Err("SCRAM: server signature mismatch".into())
        }
    }
}

fn hmac(key: &[u8], msg: &[u8]) -> [u8; 32] {
    let mut mac = HmacSha256::new_from_slice(key).expect("HMAC accepts any key length");
    mac.update(msg);
    mac.finalize().into_bytes().into()
}

/// 18 random bytes from the OS as base64 (24 printable chars, never ',').
pub fn random_nonce() -> String {
    use std::io::Read;
    let mut b = [0u8; 18];
    let ok = std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut b)).is_ok();
    if !ok {
        // Non-Unix dev machines only: mix clock, pid and a hasher seed (RandomState is OS-seeded).
        use std::collections::hash_map::RandomState;
        use std::hash::{BuildHasher, Hasher};
        for chunk in b.chunks_mut(8) {
            let mut h = RandomState::new().build_hasher();
            h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
            h.write_u32(std::process::id());
            let v = h.finish().to_le_bytes();
            chunk.copy_from_slice(&v[..chunk.len()]);
        }
    }
    base64_encode(&b)
}

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn base64_encode(input: &[u8]) -> String {
    let mut out = String::with_capacity((input.len() + 2) / 3 * 4);
    for ch in input.chunks(3) {
        let n = (ch[0] as u32) << 16 | (*ch.get(1).unwrap_or(&0) as u32) << 8 | *ch.get(2).unwrap_or(&0) as u32;
        out.push(B64[(n >> 18 & 63) as usize] as char);
        out.push(B64[(n >> 12 & 63) as usize] as char);
        out.push(if ch.len() > 1 { B64[(n >> 6 & 63) as usize] as char } else { '=' });
        out.push(if ch.len() > 2 { B64[(n & 63) as usize] as char } else { '=' });
    }
    out
}

pub fn base64_decode(s: &str) -> Option<Vec<u8>> {
    let s = s.trim_end_matches('=');
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let (mut acc, mut bits) = (0u32, 0u32);
    for c in s.bytes() {
        let v = B64.iter().position(|x| *x == c)? as u32;
        acc = (acc << 6) | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
            acc &= (1 << bits) - 1;
        }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// RFC 7677 section 3 example (user "user", password "pencil").
    #[test]
    fn rfc7677_example() {
        let mut c = ScramClient::new("rOprNGfwEbeRWgbNEkqO".into());
        // The RFC example uses "n=user"; PostgreSQL ignores the name, so rebuild the bare part to match the vector.
        c.client_first_bare = "n=user,r=rOprNGfwEbeRWgbNEkqO".into();
        let server_first = "r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096";
        let fin = c.client_final("pencil", server_first).unwrap();
        assert_eq!(
            fin,
            "c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,p=dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ="
        );
        assert!(c.verify_server_final("v=6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=").is_ok());
        assert!(c.verify_server_final("v=AAAATRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=").is_err());
        assert!(c.verify_server_final("e=invalid-proof").is_err());
    }

    #[test]
    fn rejects_bad_server_first() {
        let mut c = ScramClient::new("abc".into());
        assert!(c.client_final("pw", "r=xyz123,s=QSXCR+Q6sek8bf92,i=4096").is_err(), "nonce must extend ours");
        assert!(c.client_final("pw", "r=abc,s=QSXCR+Q6sek8bf92,i=4096").is_err(), "server must add to the nonce");
        assert!(c.client_final("pw", "r=abcdef,s=QSXCR+Q6sek8bf92,i=0").is_err());
        assert!(c.client_final("pw", "r=abcdef,s=QSXCR+Q6sek8bf92,i=99999999").is_err());
        assert!(c.client_final("pw", "m=ext,r=abcdef,s=QSXCR+Q6sek8bf92,i=4096").is_err());
        assert!(c.client_final("pw", "r=abcdef,i=4096").is_err());
    }

    #[test]
    fn base64_roundtrip_and_nonce() {
        for n in 0..40u8 {
            let data: Vec<u8> = (0..n).map(|i| i.wrapping_mul(37)).collect();
            assert_eq!(base64_decode(&base64_encode(&data)).unwrap(), data);
        }
        assert_eq!(base64_encode(b"n,,"), "biws");
        let a = random_nonce();
        assert_eq!(a.len(), 24);
        assert!(!a.contains(','));
        assert_ne!(a, random_nonce());
    }
}
