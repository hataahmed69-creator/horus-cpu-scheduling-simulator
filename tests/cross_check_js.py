"""Integration check for the Flask API and the existing Python scheduling engine.

The old filename is kept so existing project commands still work. No scheduling
algorithm is implemented or compared in JavaScript.
"""
from __future__ import annotations

import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scheduler import ALGORITHMS, Process, simulate
from web_app import app


def _assert_same_as_python(client, processes, algorithm, quantum):
    response = client.post(
        "/api/simulate",
        json={
            "processes": [
                {
                    "pid": process.pid,
                    "arrival": process.at,
                    "burst": process.bt,
                    "priority": process.priority,
                }
                for process in processes
            ],
            "algorithm": algorithm,
            "quantum": quantum,
        },
    )
    assert response.status_code == 200, response.get_json()
    actual = response.get_json()
    expected = simulate(processes, algorithm, quantum)

    assert actual["algorithm"] == expected.algo
    assert actual["total_time"] == expected.total_time
    assert [
        (segment["pid"], segment["start"], segment["end"], segment["duration"])
        for segment in actual["segments"]
    ] == [
        (segment.pid, segment.start, segment.end, segment.duration)
        for segment in expected.segments
    ]
    assert [
        (
            row["pid"], row["at"], row["burst"], row["priority"],
            row["ct"], row["tat"], row["wt"], row["response"],
        )
        for row in actual["rows"]
    ] == [
        (
            row["Process"], row["AT"], row["BT"], row["Priority"],
            row["CT"], row["TAT"], row["WT"], row["Response"],
        )
        for row in expected.rows
    ]
    metrics = actual["metrics"]
    assert metrics["avg_wt"] == expected.avg_wt
    assert metrics["avg_tat"] == expected.avg_tat
    assert metrics["avg_response"] == expected.avg_response
    assert metrics["busy_time"] == expected.busy_time
    assert metrics["total_time"] == expected.total_time


def main():
    client = app.test_client()
    base = [
        Process("P1", 0, 5, 3),
        Process("P2", 1, 2, 1),
        Process("P3", 2, 1, 2),
    ]

    for algorithm in ALGORITHMS:
        _assert_same_as_python(client, base, algorithm, 2)

    b1_b2 = [
        Process("B1", 0, 6),
        Process("B2", 0, 3),
    ]
    _assert_same_as_python(client, b1_b2, "FCFS", 2)
    b1_response = client.post(
        "/api/simulate",
        json={
            "processes": [
                {"pid":"B1","arrival":0,"burst":6},
                {"pid":"B2","arrival":0,"burst":3},
            ],
            "algorithm":"FCFS",
            "quantum":2,
        },
    )
    b1_result = b1_response.get_json()
    assert [(part["pid"], part["start"], part["end"]) for part in b1_result["segments"]] == [
        ("B1", 0, 6), ("B2", 6, 9)
    ]
    assert b1_result["rows"][1]["ct"] == 9
    assert b1_result["rows"][1]["tat"] == 9
    assert b1_result["rows"][1]["wt"] == 6
    assert b1_result["rows"][1]["response"] == 6
    assert b1_result["metrics"]["avg_wt"] == 3
    assert b1_result["metrics"]["avg_tat"] == 7.5

    idle_response = client.post(
        "/api/simulate",
        json={
            "processes":[{"pid":"Late","arrival":3,"burst":2}],
            "algorithm":"FCFS",
        },
    )
    idle_result = idle_response.get_json()
    assert [(part["pid"], part["start"], part["end"]) for part in idle_result["segments"]] == [
        ("Idle", 0, 3), ("Late", 3, 5)
    ]

    comparison = client.post(
        "/api/compare",
        json={
            "processes":[
                {"pid":"A","arrival":0,"burst":4},
                {"pid":"B","arrival":1,"burst":2},
            ],
            "quantum":2,
        },
    )
    compare_data = comparison.get_json()
    assert comparison.status_code == 200, compare_data
    assert [item["algorithm"] for item in compare_data["results"]] == [
        "FCFS", "SJF", "SRTF", "RR"
    ]
    assert [item["algorithm"] for item in compare_data["skipped"]] == [
        "PRIO_NP", "PRIO_P"
    ]

    rng = random.Random(77)
    checks = 0
    for _ in range(25):
        processes = [
            Process(
                "R" + str(index + 1),
                rng.randint(0, 8),
                rng.randint(1, 7),
                rng.randint(0, 3),
                index,
            )
            for index in range(rng.randint(1, 5))
        ]
        for algorithm in ALGORITHMS:
            _assert_same_as_python(client, processes, algorithm, rng.randint(1, 4))
            checks += 1

    print("Flask API matches Python for all 6 algorithms and " + str(checks) + " generated schedules.")
    print("B1/B2 Gantt: B1 0-6, B2 6-9; metrics and idle segment verified.")


if __name__ == "__main__":
    main()
