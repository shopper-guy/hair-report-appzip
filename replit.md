# Hair Report app

## Run

Use the **Start application** workflow (or run `npm start`). Replit runs the
Express server on port `5000` and opens it in the web preview.

## Required configuration

- `ANTHROPIC_API_KEY` is stored as a Replit Secret and is required for the
  camera-based hair analysis.
- `PORT=5000` is configured as a shared environment variable for the Replit
  web preview.

## Notes

The preview browser has no camera device, so it can show a camera-unavailable
message during automated checks. Open the app on a camera-enabled device and
allow camera access to use the capture flow.