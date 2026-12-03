//! Dilly Cloud core: the code every Rust game server used to carry its own copy of.
//!
//! Zero external crates (std only), like the servers themselves. Fix a bug here once and
//! every server gets it on its next build.
//!
//! * [`http`]      read a complete HTTP/1.1 request (headers + body) from a socket
//! * [`ws`]        RFC 6455 WebSocket handshake + frames (SHA-1, base64)
//! * [`json`]      tiny flat-JSON field readers / escaping
//! * [`ha`]        HA context: Redis + PostgreSQL wire clients, health JSON, secure-env checks
//! * [`redis_bus`] Redis pub/sub telemetry + command bus

pub mod ha;
pub mod http;
pub mod json;
pub mod redis_bus;
pub mod ws;
