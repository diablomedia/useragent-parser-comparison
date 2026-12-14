use std::error::Error;
use std::fs::File;
use std::io::{self, BufRead, BufReader};
use std::time::Instant;

use serde_json::{Value, json};
use user_agent_classifier::{PlatformName, parse};

fn format_version(ver: Option<(u16, u16, u16)>) -> Option<String> {
    ver.map(|(major, minor, patch)| format!("{major}.{minor}.{patch}"))
}

#[cfg(unix)]
fn memory_used() -> u64 {
    let mut usage = unsafe { std::mem::zeroed::<libc::rusage>() };
    if unsafe { libc::getrusage(libc::RUSAGE_SELF, &mut usage) } != 0 {
        return 0;
    }
    let peak = usage.ru_maxrss.max(0) as u64;
    if cfg!(target_os = "macos") {
        peak
    } else {
        peak * 1024
    }
}

#[cfg(not(unix))]
fn memory_used() -> u64 {
    0
}

fn run() -> Result<(), Box<dyn Error>> {
    let started = Instant::now();
    let args: Vec<_> = std::env::args_os().collect();
    if args.len() < 2 {
        return Err("pass a user-agent file".into());
    }
    let benchmark = args.iter().any(|argument| argument == "--benchmark");
    let _ = parse("Test String");
    let init_time = started.elapsed().as_secs_f64();

    let input = BufReader::new(File::open(&args[1])?);
    let mut parse_time = 0.0;
    let mut results: Vec<Value> = Vec::new();
    for line in input.lines() {
        let agent = line?;
        let agent = agent.trim_end_matches('\r');
        if agent.is_empty() {
            continue;
        }
        let before = Instant::now();
        let parsed = parse(agent);
        let elapsed = before.elapsed().as_secs_f64();
        parse_time += elapsed;
        if benchmark {
            continue;
        }
        let device_type = if parsed.is_bot {
            Some("bot")
        } else if parsed
            .platform
            .as_ref()
            .is_some_and(|p| p.name == PlatformName::IPad)
        {
            Some("tablet")
        } else if parsed.is_mobile {
            Some("phone")
        } else {
            None
        };
        results.push(json!({
            "useragent": agent,
            "parsed": {
                "browser": {
                    "name": parsed.browser.as_ref().map(|b| b.name.as_str()),
                    "version": parsed.browser.as_ref().and_then(|b| format_version(b.version)),
                },
                "platform": {
                    "name": parsed.platform.as_ref().map(|p| p.name.as_str()),
                    "version": parsed.platform.as_ref().and_then(|p| format_version(p.version)),
                },
                "device": {
                    "name": Value::Null,
                    "brand": Value::Null,
                    "type": device_type,
                    "ismobile": parsed.is_mobile,
                },
            },
            "time": elapsed,
        }));
    }
    serde_json::to_writer(
        io::stdout(),
        &json!({
            "results": results,
            "parse_time": parse_time,
            "init_time": init_time,
            "memory_used": memory_used(),
            "version": "0.1.24",
        }),
    )?;
    Ok(())
}

fn main() {
    if let Err(error) = run() {
        eprintln!("{error}");
        std::process::exit(1);
    }
}
