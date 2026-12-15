# Argo CD Plugin for Backstage

![](./docs/argo-cd-plugin.webp)

## Features

### 'ArgoCD overview' card

![](./docs/argo-cd-plugin-overview-card.png)

selected ArgoCD app details showing up after click on app name:

![](./docs/argo-cd-plugin-overview-card-details.png)

### 'ArgoCD history' card

![](./docs/argo-cd-plugin-history-card.png)

## How to add argo-cd project dependency to Backstage app

If you have your own backstage application without this plugin, here it's how to add it:

1. In the `backstage/packages/app` project add the plugin as a `package.json` dependency:

```bash
yarn add @roadiehq/backstage-plugin-argo-cd
```

2. In the `app-config.yaml` file in the root directory, add argo-cd to the proxy object and optionally add the base url for your argoCD web UI:

```yml
proxy:
  ...

  '/argocd/api':
    # url to the api of your hosted argoCD instance
    target: https://159.65.209.132/api/v1/
    changeOrigin: true
    # this line is required if your hosted argoCD instance has self-signed certificate
    secure: false
    headers:
      Cookie:
        $env: ARGOCD_AUTH_TOKEN


# optional: this will link to your argoCD web UI for each argoCD application
argocd:
  baseUrl: https://my-argocd-web-ui.com
```

3. Add plugin to the list of plugins:

```ts
// packages/app/src/plugins.ts
export { argocdPlugin } from '@roadiehq/backstage-plugin-argo-cd';
```

4. Add plugin to the `entityPage.tsx` source file:

```ts
// packages/app/src/components/catalog/EntityPage.tsx
import {
  EntityArgoCDHistoryCard,
  isArgocdAvailable,
} from '@roadiehq/backstage-plugin-argo-cd';

const overviewContent = (
  <Grid container spacing={3} alignItems="stretch">
    ...
    <EntitySwitch>
      <EntitySwitch.Case if={e => Boolean(isArgocdAvailable(e))}>
        <Grid item sm={6}>
          <EntityArgoCDHistoryCard />
        </Grid>
      </EntitySwitch.Case>
    </EntitySwitch>
    ...
  </Grid>
);
```

## How to use Argo-cd plugin in Backstage

The Argo CD plugin is a part of the Backstage sample app. To start using it for your component, you have to:

1. Add an annotation to the YAML config file of a component. If there is only a single Argo CD application for the component, you can use

   ```yml
   argocd/app-name: <app-name>
   ```

   You can also use labels to select multiple Argo CD applications for a component:

   ```yml
   argocd/app-selector: <app-selector>
   ```

   **Note:** You can only use one of the options per component.

2. Add your auth key to the environmental variables for your backstage backend server (you can acquire it by sending a GET HTTP request to Argo CD's `/session` endpoint with username and password):
   ```
   ARGOCD_AUTH_TOKEN="argocd.token=<auth-token>"
   ```

## Support for multiple ArgoCD instances - Option 1

If you want to create multiple components that fetch data from different argoCD instances, you have to add a proxy config for each instance:

```yml
proxy:
  ...

  '/argocd/api':
    target: https://<someAddress>/api/v1/
    changeOrigin: true
    secure: false
    headers:
      Cookie:
        $env: ARGOCD_AUTH_TOKEN

  '/argocd/api2':
    target: https://<otherAddress>/api/v1/
    changeOrigin: true
    secure: false
    headers:
      Cookie:
        $env: ARGOCD_AUTH_TOKEN2
```

Add all required auth tokens to environmental variables, in this example, `ARGOCD_AUTH_TOKEN2`.

And then in the following component definition annotations add a line with the url to the desired proxy path:

```yml
argocd/proxy-url: '/argocd/api2'
```

`argocd/proxy-url` annotation defaults to '/argocd/api' so it's not needed if there is only one proxy config.

## Support for multiple Argo CD instances - Option 2 - Argo CD backend plugin

If you want to create multiple components that fetch data from different Argo CD instances, you can dynamically set the Argo CD instance url by adding the following to your app-config.yaml files.

The Argo plugin will fetch the Argo CD instances an app is deployed to and use the backstage-plugin-argo-cd-backend plugin to reach out to each Argo instance based on the mapping mentioned below.

Please visit the [Argo CD Backend Plugin](https://www.npmjs.com/package/@roadiehq/backstage-plugin-argo-cd-backend) for more information

## Sync applications as the signed-in user (OAuth)

The overview card can show a **Sync** action per application. It runs with the signed-in user's own Argo CD token instead of the backend's configured token, so Argo CD's RBAC decides who may sync and no policies need to be mirrored in Backstage.

It is only shown for an instance when both of these are true:

- the backend plugin is used to find instances (`argocd.appLocatorMethods`, see Option 2 above), and
- your app registers an `argoCDAuthApiRef` implementation that returns a token for that instance.

The plugin registers a default that returns no token, so nothing changes until you override it. The token is requested per instance, because instances can trust different identity providers. `supportsInstance` is required and the action stays hidden for any other instance, so a user's token is never sent to an Argo CD that trusts a different identity provider. For example, with an OIDC provider created through `OAuth2.create` (here called `argoOidcAuthApiRef`):

```ts
// packages/app/src/apis.ts
import { argoCDAuthApiRef } from '@roadiehq/backstage-plugin-argo-cd';

createApiFactory({
  api: argoCDAuthApiRef,
  deps: { oidcAuthApi: argoOidcAuthApiRef },
  factory: ({ oidcAuthApi }) => ({
    supportsInstance: instanceName => instanceName === 'argocd-oidc',
    getToken: () => oidcAuthApi.getIdToken(),
  }),
}),
```

Argo CD must accept the token: its issuer must be the one in Argo CD's `oidc.config`, the audience must be Argo CD's client ID or listed in `allowedAudiences`, and the token must carry the claim (usually `groups`) that `argocd-rbac-cm` maps to roles allowed to `sync`. With the new frontend system, replace the plugin's `auth` API extension with one of your own:

```ts
import {
  createFrontendModule,
  ApiBlueprint,
} from '@backstage/frontend-plugin-api';
import { argoCDAuthApiRef } from '@roadiehq/backstage-plugin-argo-cd';

export const argoCDAuthModule = createFrontendModule({
  pluginId: 'argocd',
  extensions: [
    ApiBlueprint.make({
      name: 'auth',
      params: defineParams =>
        defineParams({
          api: argoCDAuthApiRef,
          deps: { oidcAuthApi: argoOidcAuthApiRef },
          factory: ({ oidcAuthApi }) => ({
            supportsInstance: instanceName => instanceName === 'argocd-oidc',
            getToken: () => oidcAuthApi.getIdToken(),
          }),
        }),
    }),
  ],
});
```

If Argo CD is reached through a proxy or tunnel, the proxy must forward the caller's `Authorization` header unchanged for the sync request (and not replace it with a service token), otherwise the sync runs as the proxy's identity.

## Support for apps in any namespace beta feature

If you want to use the "Applications in any namespace" beta [feature](https://argo-cd.readthedocs.io/en/stable/operator-manual/app-any-namespace/), you have to explicitly enable it in the configuration.

In the configuration file, you need to toggle the feature:

```yaml
argocd:
  ...
  namespacedApps: true
```

After enabling the feature, you can use the newly available `argocd/app-namespace` annotation on entities:

```yaml
metadata:
  annotations:
    argocd/app-namespace: my-test-ns
```

## Limit the number of revisions to load

The `ArgoCDHistoryCard` loads all app revisions by default. If your app has many revisions, this can lead to a lot of requests and long loading times. Therefore, you can limit the number of revisions to load in your configuration file:

```yaml
argocd:
  ...
  revisionsToLoad: 3
```

## Develop plugin locally

You can run the application by running `yarn dev` at the root of this monorepo.

You will need to perform the steps in the "How to use Argo-cd plugin in Backstage" section above.

You may also need to update the proxy target. The configuration in this repo defaults to localhost:8080.

To run the integration tests locally `yarn workspace app cy:dev` (assuming you have the application running).

## Links

- [Argo CD Backend Plugin](https://www.npmjs.com/package/@roadiehq/backstage-plugin-argo-cd-backend)
- [Backstage](https://backstage.io)
- Get hosted, managed Backstage for your company: https://roadie.io

---

Roadie gives you a hassle-free, fully customisable SaaS Backstage. Find out more here: [https://roadie.io](https://roadie.io).
