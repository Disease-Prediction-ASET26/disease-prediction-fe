# Disease Prediction frontend

The Pocket Doc web app serves patients, doctors, and administrators. It uses React, TypeScript, and
Vite. Patients submit symptoms and read saved reports. Doctors review assigned reports and publish
appointment slots. Administrators manage invitations, doctor verification, and accounts.

## Before you start

- Use the Node.js version pinned in `.nvmrc` and install npm.
- Start the
  [backend and local Hanko services](https://github.com/Disease-Prediction-ASET26/disease-prediction-be/tree/develop/docs).
- For all application containers, use the
  [Docker repository](https://github.com/Disease-Prediction-ASET26/disease-prediction-docker).

## Quick start

Run from this repository root:

```bash
npm ci
npm run dev
```

Open `http://localhost:5173`. Vite forwards `/api` to `http://localhost:8080`. Put local overrides
in the ignored `.env` file. `VITE_API_PROXY_TARGET` changes the backend target. `VITE_HANKO_API_URL`
defaults to `http://localhost:8100`. Values starting with `VITE_` are public browser configuration;
keep secrets out of them.

## Common commands

Run from this repository root after `npm ci`:

| Task                         | Command                    |
| ---------------------------- | -------------------------- |
| Start the development server | `npm run dev`              |
| Check code                   | `npm run lint`             |
| Check formatting             | `npm run format:check`     |
| Run unit tests               | `npm test`                 |
| Run integration tests        | `npm run test:integration` |
| Measure test coverage        | `npm run coverage`         |
| Build the app                | `npm run build`            |
| Preview the build            | `npm run preview`          |

## Documentation

- [Frontend guides](docs/): configuration, routes, authentication, containers, and telemetry.
- [Design guide](DESIGN.md): interface styles and component rules.
- [Product context](PRODUCT.md): users, behavior, and constraints.
- [Source](src/): components, API adapters, domain types, and routing.

## Related documentation

- [Project overview and architecture](https://github.com/Disease-Prediction-ASET26/disease-prediction-docs/tree/main/project).
- [Lab work and models](https://github.com/Disease-Prediction-ASET26/disease-prediction-docs/tree/main/organizatorial).
- [Shared contribution and release process](https://github.com/Disease-Prediction-ASET26/disease-prediction-docs/tree/main/project/contributing).
