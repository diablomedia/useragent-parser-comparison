#!/usr/bin/env python3
"""Benchmark each adapter in a fresh process and write machine-readable data."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import platform
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from latest_parsers import ROOT, latest_parsers


def version(command: list[str]) -> str | None:
    try:
        return subprocess.check_output(command, text=True, stderr=subprocess.DEVNULL).strip()
    except (OSError, subprocess.CalledProcessError):
        return None


def cpu_model() -> str | None:
    cpuinfo = Path("/proc/cpuinfo")
    if cpuinfo.is_file():
        for line in cpuinfo.read_text().splitlines():
            if line.startswith("model name"):
                return line.split(":", 1)[1].strip()
    return platform.processor() or None


def run_sample(command: list[str], timeout: int) -> tuple[dict, dict]:
    with tempfile.TemporaryFile() as stdout, tempfile.TemporaryFile() as stderr:
        started = time.perf_counter()
        process = subprocess.Popen(command, cwd=ROOT, stdout=stdout, stderr=stderr)
        if hasattr(os, "wait4"):
            deadline = started + timeout
            while True:
                pid, status, usage = os.wait4(process.pid, os.WNOHANG)
                if pid:
                    process.returncode = os.waitstatus_to_exitcode(status)
                    break
                if time.perf_counter() > deadline:
                    process.kill()
                    os.wait4(process.pid, 0)
                    raise TimeoutError(f"Benchmark timed out: {command[0]}")
                time.sleep(0.001)
            cpu = usage.ru_utime + usage.ru_stime
            rss = usage.ru_maxrss * (1024 if sys.platform.startswith("linux") else 1)
        else:
            process.wait(timeout=timeout)
            cpu = None
            rss = None
        wall = time.perf_counter() - started
        stdout.seek(0)
        stderr.seek(0)
        output = stdout.read().decode("utf-8", errors="replace")
        errors = stderr.read().decode("utf-8", errors="replace")
        if process.returncode != 0:
            raise RuntimeError(f"{command[0]} failed ({process.returncode}): {errors[-2000:]}")
        try:
            parsed = json.loads(output)
        except json.JSONDecodeError as error:
            raise ValueError(f"{command[0]} returned invalid JSON: {output[-500:]}") from error
        if not isinstance(parsed, dict) or "version" not in parsed:
            raise ValueError(f"{command[0]} returned no version")
        return parsed, {"wall_seconds": wall, "cpu_seconds": cpu, "peak_rss_bytes": rss}


def adapter_metrics(parsed: dict, observed: dict, agents: int) -> dict:
    """Add the parser's internal timings to one externally measured sample."""
    values = {}
    for source, target in (
        ("init_time", "init_seconds"),
        ("parse_time", "parse_seconds"),
        ("memory_used", "reported_memory_bytes"),
    ):
        value = parsed.get(source)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0:
            raise ValueError(f"Adapter returned invalid {source}: {value!r}")
        values[target] = value
    extra = observed["wall_seconds"] - values["init_seconds"] - values["parse_seconds"]
    if extra < -0.01:
        raise ValueError(f"Adapter timings exceed measured wall time by {-extra:.3f}s")
    values["extra_seconds"] = max(0.0, extra)
    values["parse_microseconds_per_agent"] = values["parse_seconds"] * 1_000_000 / agents
    values["agents_per_second"] = agents / values["parse_seconds"] if values["parse_seconds"] else None
    return {**observed, **values}


def median(samples: list[dict], key: str) -> float | None:
    values = [sample[key] for sample in samples if sample[key] is not None]
    return round(statistics.median(values), 6) if values else None


def collect(file: Path, parsers: list[str], iterations: int, timeout: int) -> dict:
    if iterations < 1:
        raise ValueError("iterations must be positive")
    if not file.is_file():
        raise FileNotFoundError(file)
    content = file.read_bytes()
    agent_count = sum(bool(line.strip()) for line in content.splitlines())
    if agent_count == 0:
        raise ValueError("benchmark file has no user agents")
    results: dict[str, dict] = {}
    for parser in parsers:
        executable = ROOT / "parsers" / parser / "parse.sh"
        if not executable.is_file():
            raise FileNotFoundError(executable)
        samples = []
        parser_version = None
        for iteration in range(iterations):
            parsed, sample = run_sample([str(executable), str(file), "--benchmark"], timeout)
            if parser_version is not None and parsed["version"] != parser_version:
                raise ValueError(f"{parser} changed version during the run")
            parser_version = parsed["version"]
            sample = adapter_metrics(parsed, sample, agent_count)
            samples.append(sample)
            print(f"{parser} {iteration + 1}/{iterations}: {sample['wall_seconds']:.3f}s wall, {sample['parse_seconds']:.3f}s parse", file=sys.stderr)
        results[parser] = {
            "version": parser_version,
            "wall_seconds": median(samples, "wall_seconds"),
            "cpu_seconds": median(samples, "cpu_seconds"),
            "peak_rss_bytes": median(samples, "peak_rss_bytes"),
            "init_seconds": median(samples, "init_seconds"),
            "parse_seconds": median(samples, "parse_seconds"),
            "extra_seconds": median(samples, "extra_seconds"),
            "parse_microseconds_per_agent": median(samples, "parse_microseconds_per_agent"),
            "agents_per_second": median(samples, "agents_per_second"),
            "reported_memory_bytes": median(samples, "reported_memory_bytes"),
            "samples": samples,
        }
    return {
        "measurement_version": 2,
        "file": file.name,
        "file_sha256": hashlib.sha256(content).hexdigest(),
        "agents": agent_count,
        "iterations": iterations,
        "environment": {
            "runner_os": os.getenv("RUNNER_OS") or platform.system(),
            "runner_arch": os.getenv("RUNNER_ARCH") or platform.machine(),
            "image_os": os.getenv("ImageOS"),
            "image_version": os.getenv("ImageVersion"),
            "cpu_model": cpu_model(),
            "php_version": version(["php", "-r", "echo PHP_VERSION;"]),
            "node_version": version(["node", "--version"]),
        },
        "parsers": results,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--file", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--parsers", help="Comma-separated parser directory names; defaults to latest metadata")
    parser.add_argument("--iterations", type=int, default=3)
    parser.add_argument("--timeout", type=int, default=120)
    args = parser.parse_args()
    selected = args.parsers.split(",") if args.parsers else latest_parsers()
    report = collect(args.file.resolve(), selected, args.iterations, args.timeout)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
