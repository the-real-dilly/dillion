//! Reads one complete HTTP/1.1 request from a socket.
//!
//! A single `read()` is not enough behind Cloudflare and the ingress: headers and body (and
//! even the headers themselves) often arrive in separate packets. Answering after one read
//! lost login bodies and WebSocket keys, and closing a socket with unread bytes made the
//! proxy report a server error. Every server reads requests through here.

use std::io::Read;
use std::net::TcpStream;
use std::time::Duration;

/// Largest header block accepted (bytes).
pub const MAX_HEADER_BYTES: usize = 16 * 1024;
/// Largest body read (bytes); longer bodies are truncated to this.
pub const MAX_BODY_BYTES: usize = 128 * 1024;
/// How long a client may take to send the whole request.
pub const READ_TIMEOUT: Duration = Duration::from_secs(5);

/// Reads headers up to the blank line, then exactly `Content-Length` body bytes (capped at
/// `max_body`). Returns the raw bytes (headers + body). `None` if nothing usable arrived or
/// the headers are larger than [`MAX_HEADER_BYTES`]. If the peer stops early, whatever
/// arrived is returned so the caller can still answer.
pub fn read_request_bytes<R: Read>(r: &mut R, max_body: usize) -> Option<Vec<u8>> {
    let mut data: Vec<u8> = Vec::with_capacity(2048);
    let mut chunk = [0u8; 8192];
    let header_end = loop {
        if let Some(i) = find(&data, b"\r\n\r\n") {
            break i + 4;
        }
        if data.len() > MAX_HEADER_BYTES {
            return None;
        }
        match r.read(&mut chunk) {
            Ok(0) | Err(_) => return if data.is_empty() { None } else { Some(data) },
            Ok(n) => data.extend_from_slice(&chunk[..n]),
        }
    };
    let want = header_end + content_length(&data[..header_end]).min(max_body);
    while data.len() < want {
        match r.read(&mut chunk) {
            Ok(0) | Err(_) => break,
            Ok(n) => data.extend_from_slice(&chunk[..n]),
        }
    }
    data.truncate(want.max(header_end));
    Some(data)
}

/// [`read_request_bytes`] on a socket with a read timeout of [`READ_TIMEOUT`] while reading;
/// the socket's previous timeout is restored afterwards (WebSocket loops rely on it).
pub fn read_request(stream: &mut TcpStream) -> Option<Vec<u8>> {
    let before = stream.read_timeout().ok().flatten();
    let _ = stream.set_read_timeout(Some(before.map_or(READ_TIMEOUT, |b| b.min(READ_TIMEOUT))));
    let out = read_request_bytes(stream, MAX_BODY_BYTES);
    let _ = stream.set_read_timeout(before);
    out
}

/// Like [`read_request`] but returns it as text (lossy UTF-8), the form most servers use.
pub fn read_request_string(stream: &mut TcpStream) -> Option<String> {
    read_request(stream).map(|b| String::from_utf8_lossy(&b).into_owned())
}

/// Body part of a raw request string (after the blank line), or "".
pub fn body_of(req: &str) -> &str {
    req.split_once("\r\n\r\n").map(|(_, b)| b).unwrap_or("")
}

/// Value of a header (case-insensitive name) in a raw request string.
pub fn header<'a>(req: &'a str, name: &str) -> Option<&'a str> {
    let head = req.split_once("\r\n\r\n").map(|(h, _)| h).unwrap_or(req);
    head.lines().skip(1).find_map(|l| {
        let (k, v) = l.split_once(':')?;
        k.trim().eq_ignore_ascii_case(name).then(|| v.trim())
    })
}

/// Best-guess client IP for the activity log: Cloudflare's CF-Connecting-IP, else the last
/// X-Forwarded-For entry, else the TCP peer. Headers can be forged when a request does not come
/// through the tunnel, so use this for display only, never for access or rate-limit decisions.
pub fn client_ip_for_log(req: &str, peer: Option<std::net::SocketAddr>) -> Option<String> {
    let clean = |s: &str| -> Option<String> {
        let v: String = s.trim().chars().filter(|c| c.is_ascii_hexdigit() || matches!(c, '.' | ':')).take(45).collect();
        (!v.is_empty()).then_some(v)
    };
    header(req, "cf-connecting-ip")
        .and_then(clean)
        .or_else(|| header(req, "x-forwarded-for").and_then(|v| v.split(',').last()).and_then(clean))
        .or_else(|| peer.map(|p| p.ip().to_string()))
}

/// The Sec-WebSocket-Key of an upgrade request, if any.
pub fn websocket_key(req: &str) -> Option<String> {
    header(req, "sec-websocket-key").map(|s| s.to_string())
}

fn content_length(head: &[u8]) -> usize {
    String::from_utf8_lossy(head)
        .lines()
        .find_map(|l| {
            let (k, v) = l.split_once(':')?;
            k.trim().eq_ignore_ascii_case("content-length").then(|| v.trim().parse::<usize>().unwrap_or(0))
        })
        .unwrap_or(0)
}

fn find(h: &[u8], n: &[u8]) -> Option<usize> {
    h.windows(n.len()).position(|w| w == n)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Hands the request out in pieces, like a proxy splitting packets.
    pub struct Trickle {
        parts: Vec<Vec<u8>>,
    }
    impl Read for Trickle {
        fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
            if self.parts.is_empty() {
                return Ok(0);
            }
            let p = self.parts.remove(0);
            let n = p.len().min(buf.len());
            buf[..n].copy_from_slice(&p[..n]);
            if n < p.len() {
                self.parts.insert(0, p[n..].to_vec());
            }
            Ok(n)
        }
    }

    fn trickle(whole: &[u8], cuts: &[usize]) -> Trickle {
        let mut parts = Vec::new();
        let mut last = 0;
        for &c in cuts {
            parts.push(whole[last..c].to_vec());
            last = c;
        }
        parts.push(whole[last..].to_vec());
        Trickle { parts }
    }

    #[test]
    fn body_in_separate_packets_is_read_whatever_the_split() {
        let body = r#"{"callsign":"Ace","pin":"4821"}"#;
        let req = format!("POST /api/auth/login HTTP/1.1\r\nHost: x\r\ncontent-LENGTH: {}\r\n\r\n{}", body.len(), body);
        let b = req.as_bytes();
        for cut in 1..b.len() {
            let got = read_request_bytes(&mut trickle(b, &[cut]), MAX_BODY_BYTES).unwrap();
            assert_eq!(got, b, "split at {cut}");
        }
        let got = read_request_bytes(&mut trickle(b, &[3, 20, 41, 60, b.len() - 2]), MAX_BODY_BYTES).unwrap();
        let s = String::from_utf8(got).unwrap();
        assert_eq!(body_of(&s), body);
        assert_eq!(header(&s, "Content-Length"), Some(body.len().to_string().as_str()));
    }

    #[test]
    fn websocket_key_survives_split_headers() {
        let req = b"GET /ranked HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nSec-WebSocket-Key: abc==\r\n\r\n";
        let got = read_request_bytes(&mut trickle(req, &[25, 40]), MAX_BODY_BYTES).unwrap();
        assert_eq!(websocket_key(&String::from_utf8_lossy(&got)).as_deref(), Some("abc=="));
    }

    #[test]
    fn limits_and_early_close() {
        let big = vec![b'a'; MAX_HEADER_BYTES + 10];
        assert!(read_request_bytes(&mut trickle(&big, &[]), MAX_BODY_BYTES).is_none());
        // body longer than the cap is cut at the cap; extra pipelined bytes are dropped
        let req = b"POST / HTTP/1.1\r\nContent-Length: 10\r\n\r\n0123456789EXTRA";
        let got = read_request_bytes(&mut trickle(req, &[]), 4).unwrap();
        assert!(got.ends_with(b"\r\n\r\n0123"));
        // client hangs up mid-body: we still get what arrived
        let req = b"POST / HTTP/1.1\r\nContent-Length: 10\r\n\r\n012";
        assert!(read_request_bytes(&mut trickle(req, &[]), 100).unwrap().ends_with(b"012"));
        assert!(read_request_bytes(&mut trickle(b"", &[]), 100).is_none());
    }
}
