# Authentication and routes

The frontend uses Hanko for sign-in. The backend checks each application programming interface (API)
request and owns authorization.

## Sign-in (Hanko)

Every backend call needs a signed-in user (MDD Iteration 6). Hanko Elements (`<hanko-auth>`) handles
registration and login; the Hanko SDK keeps the session token, and the API clients send it as
`Authorization: Bearer <token>`. A 401 from the backend signs the user out.

The login page offers email and Google first. After entering an email, users can choose a passcode,
password or passkey. The browser may still offer saved passkeys through autofill on the email field.
When a user opens an invitation, sign-in waits for its details before showing the registration form.
Direct sign-in opens the account's overview. A user who was asked to sign in for a specific page
returns to that page instead.

Routes: `/login` (public), `/onboarding` (first login: name, optional date of birth, consent),
`/account` (profile, consent, sign-in methods, sign out). The assessment routes need a finished
profile and an active consent; the home page stays public. Route guards only shape the UI: the
backend checks the token on every request.

On the home page, the app waits for the session and profile check before showing the visitor page
or the signed-in overview. If the profile cannot be loaded, the user can retry.

Select Pocket Doc in the header or sidebar to return home. Select your profile in the sidebar to
open account settings.

Recently viewed lists and calendars can stay on screen when you return to them. The app keeps this
data only in memory, for reuse for up to 30 seconds, and checks for updates on return. It clears the
cache when the session, signed-in profile or its access changes, and after changes such as booking
or sending a report.
Assessment and clinical report details are fetched again. Booking, cancellation and slot changes
wait for the relevant calendar to finish refreshing.

In the deployed Hanko configuration, an account created with email cannot be connected to Google.
Use email to sign in to that account. An account created with Google can also use email sign-in with
the same address. Automatic account linking is disabled.

If the backend reports an unverified primary email, the app opens Hanko's sign-in settings so the
user can verify it. The user then signs out and signs in again to obtain a session with an updated
email claim. If sign-out fails, the app warns that the server session may still be active and offers
a retry. Keep the page open while retrying: the retry token is held in memory only.

Hanko Elements stores its session token in a JavaScript-readable cookie on the app origin so the app
can send it to the backend. An injected script could read this token. A backend session with an
HttpOnly cookie would need changes to the authentication flow and CSRF protection.

## Local sign-in

Start the backend repository's Compose stack. It provides Hanko at `http://localhost:8100` and
Mailpit at `http://localhost:8025` for email passcodes. See the
[backend setup guide](https://github.com/Disease-Prediction-ASET26/disease-prediction-be/tree/develop/docs).

## Route groups

| Reader                      | Routes                                                                                 | Access                                                                       |
| --------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Visitor                     | `/`, `/login`, `/invite/:token`                                                        | Public.                                                                      |
| Signed-in user              | `/onboarding`, `/invite/accept`                                                        | Session required.                                                            |
| Account holder              | `/account`                                                                             | Completed profile required.                                                  |
| Patient assessment          | `/assessment` and its result and emergency views                                       | Profile and active patient consent required.                                 |
| Patient history and booking | `/reports`, `/reports/:assessmentId`, `/appointments`                                  | Patient role required. Booking also checks consent in the backend.           |
| Doctor                      | `/doctor/assessments`, report detail, `/doctor/schedule`, `/doctor/profile`            | Doctor role required. Backend rules control verification and each operation. |
| Administrator               | `/admin/invitations`, `/admin/doctors`, `/admin/users`, `/admin/model`, `/admin/audit` | Administrator role required.                                                 |

Result and emergency views use the submitted response in router state. A direct visit without that
state returns to the assessment form. Unknown paths show the not-found page. Some model and profile
views are placeholders; a route alone does not mean that its feature is complete.

The [routing source](../src/routing/) defines paths, guards, and navigation. The
[API adapters](../src/api/) make authenticated backend calls.

```mermaid
flowchart LR
  Public[Public page] --> Session{Signed in?}
  Session -->|No| Login[Hanko sign-in]
  Session -->|Yes| Profile{Profile complete?}
  Profile -->|No| Onboarding[Onboarding]
  Profile -->|Yes| Role{Role}
  Role --> Patient[Patient workspace]
  Role --> Doctor[Doctor workspace]
  Role --> Admin[Administrator workspace]
  Patient --> Consent{Active consent?}
  Consent -->|Yes| Assessment[New assessment]
```

Route guards guide navigation. Backend authorization also applies to direct API calls.
