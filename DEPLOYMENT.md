# Run and deploy

## Run the Flask browser interface locally

From the project root:

```bash
pip install -r requirements.txt
python web_app.py
```

Open the address printed by Flask, normally `http://127.0.0.1:5000`. The same Flask process serves the files in `site/` and the `/api/simulate` and `/api/compare` endpoints. Both endpoints call the Python engine in `scheduler/`.

## GitHub Pages limitation

GitHub Pages serves static files and cannot run Flask or Python. The Flask-connected interface therefore needs to run on the local command above or on a Python-capable web host. A static Pages deployment by itself cannot execute the scheduling API.

## Existing Streamlit dashboard

The Streamlit app in `app.py` remains available:

```bash
pip install -r requirements.txt
streamlit run app.py
```

For Streamlit Community Cloud, deploy the repository with `app.py` as the app entry point. The original university logo is at `assets/horus_university_logo.png`.
