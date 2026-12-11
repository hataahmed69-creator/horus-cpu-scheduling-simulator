"""Flask web server for the Horus simulator.

The API delegates all scheduling and metric work to scheduler/.
The existing Streamlit application in app.py remains independent.
"""
from __future__ import annotations

import os
from fractions import Fraction
from pathlib import Path
from typing import Any, Optional

from flask import Flask, abort, jsonify, request, send_from_directory

from scheduler import ALGORITHMS, PRIORITY_ALGOS, Process, simulate
from scheduler.validation import has_all_priorities, validate_processes, validate_quantum

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "site"

app = Flask(__name__, static_folder=None)


def _error(message: str, errors: Optional[list[str]] = None, status: int = 400):
    body: dict[str, Any] = {"ok": False, "error": message}
    if errors:
        body["errors"] = errors
    return jsonify(body), status


def _read_processes(payload: dict[str, Any]):
    raw_processes = payload.get("processes")
    if not isinstance(raw_processes, list):
        return None, ["The request must include a processes array."]
    if not raw_processes:
        return [], []

    processes: list[Process] = []
    malformed: list[str] = []
    for index, raw in enumerate(raw_processes):
        if not isinstance(raw, dict):
            malformed.append(f"Process row {index + 1} must be an object.")
            continue
        pid = raw.get("pid", "")
        if not isinstance(pid, str):
            pid = ""
        else:
            pid = pid.strip()
        arrival = raw.get("arrival", raw.get("at"))
        burst = raw.get("burst", raw.get("bt"))
        priority = raw.get("priority")
        processes.append(Process(pid, arrival, burst, priority, index))
    if malformed:
        return None, malformed
    return processes, []


def _fraction_text(value: Fraction) -> str:
    if value.denominator == 1:
        return str(value.numerator)
    return f"{value.numerator}/{value.denominator}"


def _metrics_json(result) -> dict[str, Any]:
    return {
        "avg_wt": result.avg_wt,
        "avg_wt_exact": _fraction_text(result.avg_wt_exact),
        "avg_tat": result.avg_tat,
        "avg_tat_exact": _fraction_text(result.avg_tat_exact),
        "avg_response": result.avg_response,
        "avg_response_exact": _fraction_text(result.avg_response_exact),
        "total_time": result.total_time,
        "busy_time": result.busy_time,
        "utilization": result.utilization,
        "throughput": result.throughput,
        "context_switches": result.context_switches,
        "preemptions": result.preemptions,
    }


def _result_json(result) -> dict[str, Any]:
    return {
        "ok": True,
        "algorithm": result.algo,
        "label": result.label,
        "quantum": result.quantum,
        "total_time": result.total_time,
        "segments": [
            {
                "pid": segment.pid,
                "start": segment.start,
                "end": segment.end,
                "duration": segment.duration,
                "slice_no": segment.slice_no,
                "note": segment.note,
            }
            for segment in result.segments
        ],
        "rows": [
            {
                "pid": row["Process"],
                "at": row["AT"],
                "burst": row["BT"],
                "priority": row["Priority"],
                "ct": row["CT"],
                "tat": row["TAT"],
                "wt": row["WT"],
                "response": row["Response"],
            }
            for row in result.rows
        ],
        "metrics": _metrics_json(result),
    }


@app.get("/")
def index():
    return send_from_directory(SITE, "index.html")


@app.get("/<path:filename>")
def site_file(filename: str):
    if filename == "api" or filename.startswith("api/"):
        abort(404)
    return send_from_directory(SITE, filename)


@app.get("/api/health")
def health():
    return jsonify({"ok": True, "algorithms": list(ALGORITHMS)})


@app.post("/api/simulate")
def api_simulate():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return _error("Send the simulation data as a JSON object.")

    processes, parse_errors = _read_processes(payload)
    if parse_errors:
        return _error("Some process rows are invalid.", parse_errors)
    algorithm = payload.get("algorithm", payload.get("algo"))
    quantum = payload.get("quantum")
    errors = validate_processes(processes, algorithm, quantum)
    if errors:
        return _error("Please correct the simulation inputs.", errors)

    try:
        result = simulate(processes, algorithm, quantum)
    except (TypeError, ValueError) as exc:
        return _error(str(exc))
    return jsonify(_result_json(result))


@app.post("/api/compare")
def api_compare():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return _error("Send the comparison data as a JSON object.")

    processes, parse_errors = _read_processes(payload)
    if parse_errors:
        return _error("Some process rows are invalid.", parse_errors)
    errors = validate_processes(processes)
    errors.extend(validate_quantum(payload.get("quantum")))
    if errors:
        return _error("Please correct the comparison inputs.", errors)

    quantum = payload["quantum"]
    all_priorities = has_all_priorities(processes)
    results = []
    skipped = []
    for algorithm, label in ALGORITHMS.items():
        if algorithm in PRIORITY_ALGOS and not all_priorities:
            skipped.append({
                "algorithm": algorithm,
                "label": label,
                "reason": "Priority is missing for one or more processes.",
            })
            continue
        try:
            result = simulate(
                processes,
                algorithm,
                quantum if algorithm == "RR" else None,
            )
        except (TypeError, ValueError) as exc:
            return _error(str(exc))
        results.append({
            "algorithm": result.algo,
            "label": result.label,
            "metrics": _metrics_json(result),
        })

    return jsonify({
        "ok": True,
        "quantum": quantum,
        "results": results,
        "skipped": skipped,
    })


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    host = os.environ.get("HOST", "127.0.0.1")
    print("Horus CPU Scheduling Simulator is running.")
    print("Open http://127.0.0.1:" + str(port))
    app.run(host=host, port=port, debug=False)
