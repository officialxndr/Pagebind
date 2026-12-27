//! A tiny web server for one question: the page Google sends people to after they sign in.
//! Test it by itself with `rustc --test src-tauri/src/back.rs`.
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::time::{Duration, Instant};

const DONE: &str = "<!doctype html><meta charset=utf-8><title>Pagebind</title><body style=\"font:17px system-ui;display:grid;place-content:center;min-height:90vh;text-align:center\"><h1 style=\"font-size:24px\">Back to Pagebind</h1><p>You can close this page.</p>";

/// Listens on a free port that only this computer can reach.
pub fn open() -> Result<(TcpListener, u16), String> {
    let l = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = l.local_addr().map_err(|e| e.to_string())?.port();
    l.set_nonblocking(true).map_err(|e| e.to_string())?;
    Ok((l, port))
}

pub fn wait(l: TcpListener, most: Duration) -> Result<String, String> {
    let until = Instant::now() + most;
    while Instant::now() < until {
        let Ok((mut s, _)) = l.accept() else {
            std::thread::sleep(Duration::from_millis(100));
            continue;
        };
        let _ = s.set_nonblocking(false);
        let _ = s.set_read_timeout(Some(Duration::from_secs(5)));
        // All of the question is read before it is answered, or the answer may be cut off.
        let (mut line, mut first) = (String::new(), String::new());
        let mut r = BufReader::new((&s).take(32_768));
        while r.read_line(&mut line).is_ok_and(|n| n > 0) {
            if first.is_empty() {
                first = line.clone();
            }
            if line.trim().is_empty() {
                break;
            }
            line.clear();
        }
        let path = first.split(' ').nth(1).unwrap_or("").to_string();
        let mine = first.starts_with("GET ") && path.contains("state=");
        let (status, body) = if mine { ("200 OK", DONE) } else { ("404 Not Found", "") };
        let _ = write!(s, "HTTP/1.1 {status}\r\ncontent-type: text/html; charset=utf-8\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}", body.len());
        let _ = s.flush();
        if mine {
            return Ok(path);
        }
    }
    Err("That sign-in took too long. Try again.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpStream;

    fn ask(port: u16, what: &str) -> String {
        let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
        write!(s, "{what} HTTP/1.1\r\nhost: x\r\naccept: */*\r\n\r\n").unwrap();
        let mut t = String::new();
        s.read_to_string(&mut t).unwrap();
        t
    }

    #[test]
    fn takes_the_answer_and_nothing_else() {
        let (l, port) = open().unwrap();
        let w = std::thread::spawn(move || wait(l, Duration::from_secs(10)));
        assert!(ask(port, "GET /favicon.ico").starts_with("HTTP/1.1 404"));
        assert!(ask(port, "POST /?state=x").starts_with("HTTP/1.1 404"));
        let t = ask(port, "GET /?state=abc&code=4%2Fgood");
        assert!(t.starts_with("HTTP/1.1 200") && t.contains("Back to Pagebind"));
        assert_eq!(w.join().unwrap().unwrap(), "/?state=abc&code=4%2Fgood");
    }

    #[test]
    fn gives_up() {
        let (l, _) = open().unwrap();
        assert!(wait(l, Duration::from_millis(250)).is_err());
    }
}
