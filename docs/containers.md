# Build and check frontend images

Run commands from this repository root unless a step names the Docker repository.

## Docker

The three Dockerfiles run the same frontend in different ways:

| File               | Use                                         | Container port |
| ------------------ | ------------------------------------------- | -------------- |
| `Dockerfile.local` | Vite development server and frontend tests. | 5173           |
| `Dockerfile.dev`   | Static Nginx image with source maps.        | 8080           |
| `Dockerfile.prod`  | Static Nginx image without source maps.     | 8080           |

## Run the application stack

The
[Docker guides](https://github.com/Disease-Prediction-ASET26/disease-prediction-docker/tree/main/docs)
own shared profile setup, ports, tests, and shutdown. Use those steps to run this frontend with the
backend and prediction service.

### Build and run a frontend image

From this repository, build an image:

```bash
docker build -f Dockerfile.dev -t disease-prediction-fe:dev .
docker build -f Dockerfile.prod -t disease-prediction-fe:prod .
```

To check the dev image with a backend running on the Docker host:

```bash
docker run --rm --name frontend-check \
  --add-host host.docker.internal:host-gateway \
  -e API_UPSTREAM=http://host.docker.internal:8080 \
  -p 127.0.0.1:18081:8080 disease-prediction-fe:dev
```

Open `http://localhost:18081`. The page can load without the backend; API requests need a backend
reachable at the configured address. Stop the container with Ctrl+C. Replace `:dev` with `:prod` to
check the production image.

For an image with the Vite development server and test dependencies:

```bash
docker build -f Dockerfile.local -t disease-prediction-fe:local .
docker run --rm disease-prediction-fe:local npm test
```

`VITE_API_BASE_URL` and `VITE_HANKO_API_URL` are build-time values; changing them requires a
rebuild. `API_UPSTREAM` is a runtime value for the Nginx images and defaults to
`http://backend:8080`. Keep `VITE_API_BASE_URL` empty to use the same-origin `/api` proxy. Do not
put secrets in `VITE_` values: they are in the browser bundle.

## CI image platforms

CI publishes Linux ARM64 images for the Oracle deployment. To enable AMD64 again, follow the
[CI image platform guide](https://github.com/Disease-Prediction-ASET26/disease-prediction-ci/blob/main/docs/images.md).

## Release versions

The shared CI workflow calculates release versions from Conventional Commits. The version in
`package.json` is the initial seed. Documentation commits do not create a production release. See
the
[CI image guide](https://github.com/Disease-Prediction-ASET26/disease-prediction-ci/tree/main/docs)
for publishing and GitOps updates.
