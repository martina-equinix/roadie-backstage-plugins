---
'@roadiehq/backstage-plugin-argo-cd-backend': minor
'@roadiehq/backstage-plugin-argo-cd': minor
---

Add a Sync action to the ArgoCD overview card that runs with the signed-in user's own Argo CD token instead of the backend token.

The backend gets `POST /argoInstance/:argoInstanceName/applications/:argoAppName/sync`, which requires the user's token in the `X-Argocd-Authorization` header and never falls back to the instance token. The frontend gets `argoCDAuthApiRef`, whose `getToken({ instanceName })` supplies the token per instance. The action is hidden until an app overrides `argoCDAuthApiRef`.
