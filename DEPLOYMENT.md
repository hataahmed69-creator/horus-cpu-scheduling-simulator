# Deploy online

The repository contains two ways to publish the project:

## GitHub Pages browser simulator

The standalone version in `site/` is published by `.github/workflows/deploy-pages.yml` whenever changes to `site/` or the workflow are pushed to `main`.

GitHub Pages URL:

https://hataahmed69-creator.github.io/horus-cpu-scheduling-simulator/

If the repository has not used Pages before, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. The workflow uploads the static site and deploys it.

## Streamlit Community Cloud dashboard

The Python dashboard in `app.py` needs a Streamlit host; GitHub Pages only serves the static `site/` version.

1. Push the complete project folder to GitHub; keep `app.py` and `requirements.txt` at the repository root.
2. Sign in to [Streamlit Community Cloud](https://share.streamlit.io/) with the GitHub account that can access the repository.
3. Choose **Create app**, select this repository and the `main` branch, and set the app file to `app.py`.
4. Deploy, then share the generated `*.streamlit.app` address.

The app reads the original university logo from `assets/horus_university_logo.png`.