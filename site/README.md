# Horus CPU Scheduling Simulator — browser interface

The browser page uses the Python scheduling engine through Flask. JavaScript handles form input, API requests, table output, and Gantt drawing; it does not implement scheduling algorithms.

## Start the app

From the project root, install the requirements and start Flask:

```bash
pip install -r requirements.txt
python web_app.py
```

Open the localhost address printed by Flask, normally `http://127.0.0.1:5000`. Flask serves this folder and its `/api/simulate` and `/api/compare` endpoints from one origin. Opening `index.html` through Live Server or GitHub Pages does not start Python, so those static hosts cannot run the scheduling API.

## Browser files

- `index.html` contains the Arabic RTL page and loads `scheduler.js` before `app.js`.
- `scheduler.js` is a small same-origin `fetch` client for the Flask API.
- `app.js` renders the results returned by Python. Gantt segment positions and widths use the absolute `start` and `end` fields returned by the scheduler.
- `styles.css` contains the responsive site design.
- `assets/horus_university_logo.png` is the original university logo.

The Python engine supports FCFS, non-preemptive SJF/SJN, preemptive SRTF, both Priority modes, and Round Robin. It calculates CT, TAT, WT, RT, averages, and the timeline used by both the Gantt chart and process table. GitHub Pages is static hosting; use Flask on a Python-capable host for a public interface connected to this API.
