# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Patients who experience symptoms and want to understand possible conditions and seek care.

## Product purpose

Pocket Doc helps patients describe symptoms and receive an assessment with possible conditions,
explanations, and precautions. Results are not a medical diagnosis. Emergency warnings take priority
over the assessment flow.

## Operating context

Patients can enter symptoms in their own words, select them from a checklist, and answer follow-up
questions when needed. They can review saved assessments. Sign-in, a completed profile, and active
health data consent are required to submit an assessment.

## Capabilities and constraints

- The app shows an emergency alert instead of continuing the normal assessment when an emergency is
  detected.
- Patients can manage their profile and consent in their account.
- Patients can share reports separately from appointments. Booking requires active consent. Doctors
  inherit their clinic from the invitation. Fictional clinics are for testing only.

## Brand commitments

The patient web app uses the name Pocket Doc.

## Evidence on hand

The app's current behavior and copy are in `src/`. Setup starts in [the README](README.md). Routes
are described in the [frontend guides](docs/). Do not invent clinical validation, outcomes,
testimonials, or other proof.

## Product principles

- Make symptom assessment understandable to patients.
- Keep the limits of predictions clear and give emergency warnings priority.
- Respect patient consent and access to personal health information.
- Describe available and planned features accurately.
