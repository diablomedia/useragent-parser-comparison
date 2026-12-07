use std::error::Error;
use std::fs::File;
use std::io::{self, BufRead, BufReader};
use std::path::PathBuf;
use std::time::Instant;

use serde_json::{Value, json};
use ua_parser::{Extractor, Regexes};

fn version(parts: &[Option<&str>]) -> Option<String> {
    let populated: Vec<_> = parts
        .iter()
        .filter_map(|part| *part)
        .filter(|part| !part.is_empty())
        .collect();
    if populated.is_empty() {
        None
    } else {
        Some(populated.join("."))
    }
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
    let adapter_dir = PathBuf::from(&args[0])
        .canonicalize()?
        .parent()
        .ok_or("missing binary directory")?
        .parent()
        .ok_or("missing target directory")?
        .parent()
        .ok_or("missing adapter directory")?
        .to_path_buf();
    let regexes = std::fs::read_to_string(adapter_dir.join("data/uap-core/regexes.yaml"))?;
    let definitions: Regexes<'_> = serde_yaml::from_str(&regexes)?;
    let parser = Extractor::try_from(definitions)?;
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
        let (browser, platform, device) = parser.extract(agent);
        let elapsed = before.elapsed().as_secs_f64();
        parse_time += elapsed;
        if benchmark {
            continue;
        }
        results.push(json!({
            "useragent": agent,
            "parsed": {
                "browser": {
                    "name": browser.as_ref().map(|item| item.family.as_ref()),
                    "version": browser.as_ref().and_then(|item| version(&[item.major, item.minor, item.patch, item.patch_minor])),
                },
                "platform": {
                    "name": platform.as_ref().map(|item| item.os.as_ref()),
                    "version": platform.as_ref().and_then(|item| version(&[
                        item.major.as_deref(), item.minor.as_deref(), item.patch.as_deref(), item.patch_minor.as_deref()
                    ])),
                },
                "device": {
                    "name": device.as_ref().and_then(|item| item.model.as_deref()),
                    "brand": device.as_ref().and_then(|item| item.brand.as_deref()),
                    "type": Value::Null,
                    "ismobile": Value::Null,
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
            "version": "0.2.2",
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
