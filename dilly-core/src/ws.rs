//! Pure-std RFC 6455 WebSocket: handshake (SHA-1 + base64) and frame encode/decode.

use std::io::Write;
use std::net::TcpStream;

/// Pure-Rust SHA-1 (FIPS 180-4) for RFC 6455 Sec-WebSocket-Accept handshake.
pub fn sha1(data: &[u8]) -> [u8; 20] {
    let mut h: [u32; 5] = [0x67452301, 0xEFCDAB89, 0x98BADCFE, 0x10325476, 0xC3D2E1F0];
    let bit_len = (data.len() as u64) * 8;
    let mut msg = data.to_vec();
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in msg.chunks_exact(64) {
        let mut w = [0u32; 80];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let [mut a, mut b, mut c, mut d, mut e] = h;
        for i in 0..80 {
            let (f, k) = match i {
                0..=19 => ((b & c) | ((!b) & d), 0x5A827999u32),
                20..=39 => (b ^ c ^ d, 0x6ED9EBA1u32),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1BBCDCu32),
                _ => (b ^ c ^ d, 0xCA62C1D6u32),
            };
            let temp = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(w[i]);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = temp;
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
    }

    let mut out = [0u8; 20];
    for (i, word) in h.iter().enumerate() {
        out[i * 4..i * 4 + 4].copy_from_slice(&word.to_be_bytes());
    }
    out
}

pub fn base64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((input.len() + 2) / 3 * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(triple & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

pub fn compute_ws_accept(client_key: &str) -> String {
    let mut combined = String::from(client_key.trim());
    combined.push_str("258EAFA5-E914-47DA-95CA-C5AB0DC85B11");
    base64_encode(&sha1(combined.as_bytes()))
}

pub fn encode_frame(opcode: u8, payload: &[u8]) -> Vec<u8> {
    let mut frame = Vec::with_capacity(payload.len() + 10);
    frame.push(0x80 | (opcode & 0x0F));
    let len = payload.len();
    if len < 126 {
        frame.push(len as u8);
    } else if len <= 65535 {
        frame.push(126);
        frame.extend_from_slice(&(len as u16).to_be_bytes());
    } else {
        frame.push(127);
        frame.extend_from_slice(&(len as u64).to_be_bytes());
    }
    frame.extend_from_slice(payload);
    frame
}

pub fn send_ws_text(stream: &mut TcpStream, msg: &str) -> bool {
    let frame = encode_frame(0x1, msg.as_bytes());
    stream.write_all(&frame).is_ok()
}

/// Largest frame payload accepted by [`try_decode_frame`]; bigger frames decode as a close.
pub const MAX_FRAME_BYTES: usize = 256 * 1024;

/// Decodes one frame from the front of `buf`: `(opcode, unmasked payload, bytes consumed)`,
/// or `None` until the whole frame has arrived. Frames over [`MAX_FRAME_BYTES`] come back as
/// a close (opcode 8) consuming the whole buffer.
pub fn try_decode_frame(buf: &[u8]) -> Option<(u8, Vec<u8>, usize)> {
    try_decode_frame_max(buf, MAX_FRAME_BYTES)
}

/// [`try_decode_frame`] with a caller-chosen payload limit.
pub fn try_decode_frame_max(buf: &[u8], max_len: usize) -> Option<(u8, Vec<u8>, usize)> {
    if buf.len() < 2 {
        return None;
    }
    let opcode = buf[0] & 0x0F;
    let masked = (buf[1] & 0x80) != 0;
    let mut len = (buf[1] & 0x7F) as usize;
    let mut offset = 2;

    if len == 126 {
        if buf.len() < 4 {
            return None;
        }
        len = u16::from_be_bytes([buf[2], buf[3]]) as usize;
        offset = 4;
    } else if len == 127 {
        if buf.len() < 10 {
            return None;
        }
        len = u64::from_be_bytes([
            buf[2], buf[3], buf[4], buf[5], buf[6], buf[7], buf[8], buf[9],
        ]) as usize;
        offset = 10;
    }

    if len > max_len {
        return Some((0x8, Vec::new(), buf.len()));
    }

    let mask_key = if masked {
        if buf.len() < offset + 4 {
            return None;
        }
        let k = [buf[offset], buf[offset + 1], buf[offset + 2], buf[offset + 3]];
        offset += 4;
        Some(k)
    } else {
        None
    };

    if buf.len() < offset + len {
        return None;
    }

    let mut payload = buf[offset..offset + len].to_vec();
    if let Some(k) = mask_key {
        for (i, b) in payload.iter_mut().enumerate() {
            *b ^= k[i % 4];
        }
    }
    Some((opcode, payload, offset + len))
}

/// Same as [`try_decode_frame`] but takes the frame off the front of a growing buffer.
pub fn take_frame(buf: &mut Vec<u8>) -> Option<(u8, Vec<u8>)> {
    let (op, payload, used) = try_decode_frame(buf)?;
    buf.drain(..used.min(buf.len()));
    Some((op, payload))
}

/// The 101 Switching Protocols response for a Sec-WebSocket-Key.
pub fn handshake_response(client_key: &str) -> String {
    format!(
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {}\r\n\r\n",
        compute_ws_accept(client_key)
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rfc6455_accept_and_sha1() {
        // RFC 6455 section 1.3 example
        assert_eq!(compute_ws_accept("dGhlIHNhbXBsZSBub25jZQ=="), "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");
        assert_eq!(base64_encode(&sha1(b"abc")), "qZk+NkcGgWq6PiVxeFDCbJzQ2J0=");
        assert_eq!(base64_encode(b"f"), "Zg==");
    }

    #[test]
    fn frames_roundtrip_masked_and_split() {
        for len in [0usize, 5, 125, 126, 300, 70_000] {
            let payload: Vec<u8> = (0..len).map(|i| (i % 251) as u8).collect();
            // client frames are masked
            let mask = [1u8, 2, 3, 4];
            let mut f = encode_frame(0x2, &payload);
            let hdr = f.len() - len;
            f[1] |= 0x80;
            let mut masked = f[..hdr].to_vec();
            masked.extend_from_slice(&mask);
            masked.extend(payload.iter().enumerate().map(|(i, b)| b ^ mask[i % 4]));
            assert!(try_decode_frame(&masked[..masked.len() - 1]).is_none());
            let (op, got, used) = try_decode_frame(&masked).unwrap();
            assert_eq!((op, used), (0x2, masked.len()));
            assert_eq!(got, payload);
            let mut buf = masked.clone();
            buf.extend_from_slice(&encode_frame(0x1, b"next"));
            assert_eq!(take_frame(&mut buf).unwrap().1, payload);
            assert_eq!(take_frame(&mut buf).unwrap(), (0x1, b"next".to_vec()));
            assert!(buf.is_empty());
        }
        let huge = encode_frame(0x2, &vec![0u8; MAX_FRAME_BYTES + 1]);
        assert_eq!(try_decode_frame(&huge).unwrap().0, 0x8);
    }
}
